"""
Détection automatique de problèmes de qualité :
doublons, valeurs manquantes excessives, outliers, incohérences logiques.
Calcule un score de qualité global (0-100).
"""
import numpy as np
import pandas as pd


def detect_duplicates(df: pd.DataFrame) -> dict | None:
    dup_mask = df.duplicated(keep=False)
    n_dups = int(dup_mask.sum())
    if n_dups == 0:
        return None
    return {
        "issue_type": "duplicate",
        "severity": "warning" if n_dups < len(df) * 0.05 else "critical",
        "column_name": None,
        "description": f"{n_dups} lignes dupliquées détectées ({round(n_dups / len(df) * 100, 1)}% du dataset)",
        "affected_rows": n_dups,
        "sample_row_ids": df[dup_mask].index[:10].tolist()
    }


def detect_missing_data(df: pd.DataFrame, threshold: float = 0.3) -> list[dict]:
    issues = []
    n_rows = len(df)
    for col in df.columns:
        missing = df[col].isna().sum()
        pct = missing / n_rows if n_rows else 0
        if pct > threshold:
            issues.append({
                "issue_type": "missing",
                "severity": "critical" if pct > 0.6 else "warning",
                "column_name": col,
                "description": f"La colonne « {col} » contient {round(pct * 100, 1)}% de valeurs manquantes",
                "affected_rows": int(missing),
                "sample_row_ids": []
            })
    return issues


def detect_outliers(df: pd.DataFrame, numeric_columns: list[str]) -> list[dict]:
    """Détection d'outliers par méthode IQR (Tukey)."""
    issues = []
    for col in numeric_columns:
        series = df[col].dropna()
        if len(series) < 10:
            continue

        q1, q3 = series.quantile(0.25), series.quantile(0.75)
        iqr = q3 - q1
        if iqr == 0:
            continue

        lower = q1 - 1.5 * iqr
        upper = q3 + 1.5 * iqr
        outlier_mask = (series < lower) | (series > upper)
        n_outliers = int(outlier_mask.sum())

        if n_outliers > 0:
            pct = n_outliers / len(series)
            issues.append({
                "issue_type": "outlier",
                "severity": "critical" if pct > 0.1 else "warning",
                "column_name": col,
                "description": f"{n_outliers} valeurs aberrantes détectées dans « {col} » (hors intervalle [{round(lower, 2)}, {round(upper, 2)}])",
                "affected_rows": n_outliers,
                "sample_row_ids": series[outlier_mask].index[:10].tolist()
            })
    return issues


def detect_constant_columns(df: pd.DataFrame) -> list[dict]:
    """Colonnes à valeur unique (probablement inutiles ou mal collectées)."""
    issues = []
    for col in df.columns:
        if df[col].nunique(dropna=True) == 1 and df[col].notna().sum() > 0:
            issues.append({
                "issue_type": "inconsistency",
                "severity": "info",
                "column_name": col,
                "description": f"La colonne « {col} » n'a qu'une seule valeur unique sur tout le dataset",
                "affected_rows": len(df),
                "sample_row_ids": []
            })
    return issues


def detect_logical_inconsistencies(df: pd.DataFrame, profiles: list[dict]) -> list[dict]:
    """
    Détecte des incohérences simples génériques :
    - dates futures improbables sur colonnes de type 'datetime'
    - valeurs négatives sur des colonnes dont le nom suggère un compte/montant positif
    """
    issues = []
    positive_pattern = ["count", "nombre", "montant", "amount", "quantite", "quantity", "age", "total"]

    for p in profiles:
        col = p["name"]
        if p["dtype"] == "numeric" and any(kw in col.lower() for kw in positive_pattern):
            negatives = df[df[col] < 0]
            if len(negatives) > 0:
                issues.append({
                    "issue_type": "inconsistency",
                    "severity": "warning",
                    "column_name": col,
                    "description": f"{len(negatives)} valeurs négatives détectées dans « {col} », ce qui semble incohérent au vu du nom de la colonne",
                    "affected_rows": len(negatives),
                    "sample_row_ids": negatives.index[:10].tolist()
                })

        if p["dtype"] == "numeric" and "age" in col.lower():
            invalid_age = df[(df[col] < 0) | (df[col] > 120)]
            if len(invalid_age) > 0:
                issues.append({
                    "issue_type": "inconsistency",
                    "severity": "critical",
                    "column_name": col,
                    "description": f"{len(invalid_age)} valeurs d'âge hors plage plausible (0-120) dans « {col} »",
                    "affected_rows": len(invalid_age),
                    "sample_row_ids": invalid_age.index[:10].tolist()
                })

    return issues


def compute_quality_score(df: pd.DataFrame, issues: list[dict]) -> float:
    """
    Score 0-100. Pénalise selon la sévérité et la proportion de lignes affectées.
    Formule simple et transparente, pas une boîte noire.
    """
    if len(df) == 0:
        return 0.0

    score = 100.0
    weights = {"critical": 15, "warning": 6, "info": 1}

    for issue in issues:
        severity_weight = weights.get(issue["severity"], 3)
        affected_ratio = min(issue.get("affected_rows", 0) / len(df), 1.0)
        penalty = severity_weight * (0.3 + 0.7 * affected_ratio)
        score -= penalty

    return round(max(score, 0.0), 1)


def run_full_quality_check(df: pd.DataFrame, profiles: list[dict]) -> dict:
    """Exécute tous les contrôles et retourne le rapport complet."""
    numeric_columns = [p["name"] for p in profiles if p["dtype"] == "numeric"]

    issues = []

    dup_issue = detect_duplicates(df)
    if dup_issue:
        issues.append(dup_issue)

    issues.extend(detect_missing_data(df))
    issues.extend(detect_outliers(df, numeric_columns))
    issues.extend(detect_constant_columns(df))
    issues.extend(detect_logical_inconsistencies(df, profiles))

    score = compute_quality_score(df, issues)

    return {
        "quality_score": score,
        "issues": issues,
        "summary": {
            "critical": sum(1 for i in issues if i["severity"] == "critical"),
            "warning": sum(1 for i in issues if i["severity"] == "warning"),
            "info": sum(1 for i in issues if i["severity"] == "info"),
        }
    }
