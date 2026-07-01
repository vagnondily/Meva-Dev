"""
Moteur statistique. Chaque fonction retourne une structure JSON-sérialisable
prête à être stockée dans `analyses.result` et affichée côté frontend.
"""
import numpy as np
import pandas as pd
from scipy import stats as scipy_stats
import statsmodels.api as sm
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.preprocessing import StandardScaler


def _clean_numeric(series: pd.Series) -> pd.Series:
    return pd.to_numeric(series, errors="coerce").dropna()


# ─────────────────────────────────────────
# DESCRIPTIVES
# ─────────────────────────────────────────
def descriptive_stats(df: pd.DataFrame, columns: list[str]) -> dict:
    result = {}
    for col in columns:
        series = df[col]
        numeric = _clean_numeric(series)

        if len(numeric) > 0 and len(numeric) / max(len(series.dropna()), 1) > 0.7:
            result[col] = {
                "type": "numeric",
                "count": int(numeric.count()),
                "mean": float(numeric.mean()),
                "median": float(numeric.median()),
                "std": float(numeric.std()) if len(numeric) > 1 else 0.0,
                "min": float(numeric.min()),
                "max": float(numeric.max()),
                "q1": float(numeric.quantile(0.25)),
                "q3": float(numeric.quantile(0.75)),
                "skewness": float(scipy_stats.skew(numeric)) if len(numeric) > 2 else None,
                "missing": int(series.isna().sum())
            }
        else:
            vc = series.dropna().value_counts().head(15)
            result[col] = {
                "type": "categorical",
                "count": int(series.dropna().count()),
                "unique": int(series.nunique()),
                "mode": str(vc.index[0]) if len(vc) else None,
                "distribution": [{"value": str(k), "count": int(v), "pct": round(v / series.dropna().count() * 100, 1)} for k, v in vc.items()],
                "missing": int(series.isna().sum())
            }
    return result


# ─────────────────────────────────────────
# TABLEAUX CROISÉS
# ─────────────────────────────────────────
def crosstab(df: pd.DataFrame, row_col: str, col_col: str, normalize: str | None = None) -> dict:
    table = pd.crosstab(df[row_col], df[col_col], normalize=normalize)
    chi2, p, dof, _ = scipy_stats.chi2_contingency(pd.crosstab(df[row_col], df[col_col]))

    return {
        "table": table.round(3).to_dict(orient="index"),
        "row_categories": table.index.astype(str).tolist(),
        "col_categories": table.columns.astype(str).tolist(),
        "chi2": float(chi2),
        "p_value": float(p),
        "significant": bool(p < 0.05),
        "degrees_of_freedom": int(dof)
    }


# ─────────────────────────────────────────
# CORRÉLATION
# ─────────────────────────────────────────
def correlation_matrix(df: pd.DataFrame, columns: list[str], method: str = "pearson") -> dict:
    numeric_df = df[columns].apply(pd.to_numeric, errors="coerce")
    corr = numeric_df.corr(method=method)

    # P-values pour chaque paire
    p_values = pd.DataFrame(np.ones(corr.shape), index=corr.index, columns=corr.columns)
    for c1 in columns:
        for c2 in columns:
            if c1 == c2:
                continue
            pair = numeric_df[[c1, c2]].dropna()
            if len(pair) > 2:
                if method == "pearson":
                    _, p = scipy_stats.pearsonr(pair[c1], pair[c2])
                else:
                    _, p = scipy_stats.spearmanr(pair[c1], pair[c2])
                p_values.loc[c1, c2] = p

    return {
        "matrix": corr.round(3).to_dict(orient="index"),
        "p_values": p_values.round(4).to_dict(orient="index"),
        "method": method
    }


# ─────────────────────────────────────────
# RÉGRESSION LINÉAIRE / LOGISTIQUE
# ─────────────────────────────────────────
def linear_regression(df: pd.DataFrame, target: str, predictors: list[str]) -> dict:
    data = df[[target] + predictors].apply(pd.to_numeric, errors="coerce").dropna()
    if len(data) < len(predictors) + 2:
        raise ValueError("Pas assez d'observations valides pour la régression")

    X = sm.add_constant(data[predictors])
    y = data[target]
    model = sm.OLS(y, X).fit()

    return {
        "type": "linear",
        "r_squared": float(model.rsquared),
        "adj_r_squared": float(model.rsquared_adj),
        "f_pvalue": float(model.f_pvalue),
        "n_observations": int(model.nobs),
        "coefficients": [
            {
                "variable": "const" if name == "const" else name,
                "coefficient": float(model.params[name]),
                "std_error": float(model.bse[name]),
                "p_value": float(model.pvalues[name]),
                "significant": bool(model.pvalues[name] < 0.05),
                "conf_int_low": float(model.conf_int().loc[name, 0]),
                "conf_int_high": float(model.conf_int().loc[name, 1])
            }
            for name in model.params.index
        ]
    }


def logistic_regression(df: pd.DataFrame, target: str, predictors: list[str]) -> dict:
    data = df[[target] + predictors].apply(pd.to_numeric, errors="coerce").dropna()
    if data[target].nunique() != 2:
        raise ValueError("La variable cible doit être binaire (0/1) pour une régression logistique")

    X = sm.add_constant(data[predictors])
    y = data[target]
    model = sm.Logit(y, X).fit(disp=0)

    return {
        "type": "logistic",
        "pseudo_r_squared": float(model.prsquared),
        "log_likelihood": float(model.llf),
        "n_observations": int(model.nobs),
        "coefficients": [
            {
                "variable": name,
                "coefficient": float(model.params[name]),
                "odds_ratio": float(np.exp(model.params[name])),
                "p_value": float(model.pvalues[name]),
                "significant": bool(model.pvalues[name] < 0.05)
            }
            for name in model.params.index
        ]
    }


# ─────────────────────────────────────────
# TESTS D'HYPOTHÈSES
# ─────────────────────────────────────────
def t_test(df: pd.DataFrame, value_col: str, group_col: str) -> dict:
    groups = df[group_col].dropna().unique()
    if len(groups) != 2:
        raise ValueError("Le test t nécessite exactement 2 groupes")

    g1 = _clean_numeric(df[df[group_col] == groups[0]][value_col])
    g2 = _clean_numeric(df[df[group_col] == groups[1]][value_col])

    stat, p = scipy_stats.ttest_ind(g1, g2, equal_var=False)

    return {
        "test": "Welch t-test",
        "group_1": {"label": str(groups[0]), "mean": float(g1.mean()), "n": len(g1)},
        "group_2": {"label": str(groups[1]), "mean": float(g2.mean()), "n": len(g2)},
        "statistic": float(stat),
        "p_value": float(p),
        "significant": bool(p < 0.05)
    }


def anova(df: pd.DataFrame, value_col: str, group_col: str) -> dict:
    groups = [_clean_numeric(g[value_col]) for _, g in df.groupby(group_col)]
    groups = [g for g in groups if len(g) > 1]
    stat, p = scipy_stats.f_oneway(*groups)

    return {
        "test": "ANOVA",
        "n_groups": len(groups),
        "statistic": float(stat),
        "p_value": float(p),
        "significant": bool(p < 0.05)
    }


# ─────────────────────────────────────────
# SÉRIES TEMPORELLES
# ─────────────────────────────────────────
def timeseries_analysis(df: pd.DataFrame, date_col: str, value_col: str, freq: str = "M") -> dict:
    data = df[[date_col, value_col]].copy()
    data[date_col] = pd.to_datetime(data[date_col], errors="coerce")
    data[value_col] = pd.to_numeric(data[value_col], errors="coerce")
    data = data.dropna().sort_values(date_col)

    series = data.set_index(date_col)[value_col].resample(freq).mean()
    series = series.interpolate()

    trend_x = np.arange(len(series))
    if len(series) > 2:
        slope, intercept, r_value, p_value, _ = scipy_stats.linregress(trend_x, series.values)
        trend = {
            "slope": float(slope),
            "direction": "hausse" if slope > 0 else "baisse" if slope < 0 else "stable",
            "r_squared": float(r_value ** 2),
            "p_value": float(p_value)
        }
    else:
        trend = None

    return {
        "points": [{"date": str(idx.date()), "value": round(float(v), 3)} for idx, v in series.items()],
        "trend": trend,
        "mean": float(series.mean()),
        "std": float(series.std()) if len(series) > 1 else 0.0
    }


def forecast_simple(df: pd.DataFrame, date_col: str, value_col: str, periods: int = 6, freq: str = "M") -> dict:
    """Prévision simple par lissage exponentiel (Holt-Winters sans saisonnalité forcée)."""
    from statsmodels.tsa.holtwinters import ExponentialSmoothing

    data = df[[date_col, value_col]].copy()
    data[date_col] = pd.to_datetime(data[date_col], errors="coerce")
    data[value_col] = pd.to_numeric(data[value_col], errors="coerce")
    data = data.dropna().sort_values(date_col)
    series = data.set_index(date_col)[value_col].resample(freq).mean().interpolate()

    if len(series) < 4:
        raise ValueError("Au moins 4 points de données sont nécessaires pour une prévision")

    model = ExponentialSmoothing(series, trend="add", seasonal=None).fit()
    forecast = model.forecast(periods)

    return {
        "historical": [{"date": str(idx.date()), "value": round(float(v), 3)} for idx, v in series.items()],
        "forecast": [{"date": str(idx.date()), "value": round(float(v), 3)} for idx, v in forecast.items()]
    }


# ─────────────────────────────────────────
# CLUSTERING / SEGMENTATION
# ─────────────────────────────────────────
def kmeans_clustering(df: pd.DataFrame, columns: list[str], n_clusters: int = 3) -> dict:
    data = df[columns].apply(pd.to_numeric, errors="coerce").dropna()
    if len(data) < n_clusters * 2:
        raise ValueError("Pas assez d'observations pour ce nombre de clusters")

    scaler = StandardScaler()
    scaled = scaler.fit_transform(data)

    model = KMeans(n_clusters=n_clusters, random_state=42, n_init=10)
    labels = model.fit_predict(scaled)

    data_result = data.copy()
    data_result["cluster"] = labels

    cluster_profiles = []
    for c in range(n_clusters):
        subset = data_result[data_result["cluster"] == c]
        cluster_profiles.append({
            "cluster": c,
            "size": len(subset),
            "pct": round(len(subset) / len(data_result) * 100, 1),
            "centroid": {col: round(float(subset[col].mean()), 3) for col in columns}
        })

    return {
        "n_clusters": n_clusters,
        "clusters": cluster_profiles,
        "inertia": float(model.inertia_),
        "row_assignments": labels.tolist()
    }


def pca_analysis(df: pd.DataFrame, columns: list[str], n_components: int = 2) -> dict:
    data = df[columns].apply(pd.to_numeric, errors="coerce").dropna()
    scaler = StandardScaler()
    scaled = scaler.fit_transform(data)

    n_components = min(n_components, len(columns), len(data))
    model = PCA(n_components=n_components)
    components = model.fit_transform(scaled)

    return {
        "explained_variance_ratio": model.explained_variance_ratio_.tolist(),
        "cumulative_variance": np.cumsum(model.explained_variance_ratio_).tolist(),
        "loadings": {
            columns[i]: model.components_[:, i].tolist() for i in range(len(columns))
        },
        "points": components[:, :2].tolist() if n_components >= 2 else components[:, 0].tolist()
    }
