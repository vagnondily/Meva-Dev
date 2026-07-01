"""
Profiling automatique : détecte le type sémantique de chaque colonne,
calcule les statistiques de base, identifie les colonnes candidates
à être des identifiants ou des coordonnées géographiques.
"""
import re
import numpy as np
import pandas as pd

GEO_PATTERNS = re.compile(r"(lat|lon|lng|longitude|latitude|gps|coord)", re.IGNORECASE)
ID_PATTERNS = re.compile(r"(^id$|_id$|^uuid$|^code$|identifier)", re.IGNORECASE)


def infer_dtype(series: pd.Series) -> str:
    """Détermine le type sémantique d'une colonne (au-delà du dtype pandas brut)."""
    non_null = series.dropna()
    if len(non_null) == 0:
        return "empty"

    # Booléen
    unique_vals = set(non_null.astype(str).str.lower().unique())
    if unique_vals.issubset({"true", "false", "0", "1", "oui", "non", "yes", "no"}) and len(unique_vals) <= 2:
        return "boolean"

    # Numérique
    if pd.api.types.is_numeric_dtype(series):
        if non_null.nunique() <= 10 and (non_null % 1 == 0).all():
            return "categorical_numeric"
        return "numeric"

    # Date
    if pd.api.types.is_datetime64_any_dtype(series):
        return "datetime"

    try:
        parsed = pd.to_datetime(non_null.iloc[:50], errors="coerce", format="mixed")
        if parsed.notna().sum() / max(len(parsed), 1) > 0.8:
            return "datetime"
    except Exception:
        pass

    # Catégoriel vs texte libre
    ratio_unique = non_null.nunique() / len(non_null)
    if ratio_unique < 0.5 and non_null.nunique() < 100:
        return "categorical"

    avg_len = non_null.astype(str).str.len().mean()
    if avg_len > 60:
        return "text"

    return "text_short"


def profile_dataset(df: pd.DataFrame) -> list[dict]:
    """Retourne le profil complet de chaque colonne d'un DataFrame."""
    profiles = []
    n_rows = len(df)

    for position, col in enumerate(df.columns):
        series = df[col]
        missing = int(series.isna().sum())
        dtype = infer_dtype(series)

        is_likely_id = bool(ID_PATTERNS.search(col)) or (
            series.nunique() == n_rows and n_rows > 1
        )
        is_likely_geo = bool(GEO_PATTERNS.search(col))

        stats = {}
        non_null = series.dropna()

        if dtype == "numeric" and len(non_null) > 0:
            stats = {
                "min": float(non_null.min()),
                "max": float(non_null.max()),
                "mean": float(non_null.mean()),
                "median": float(non_null.median()),
                "std": float(non_null.std()) if len(non_null) > 1 else 0.0,
                "q1": float(non_null.quantile(0.25)),
                "q3": float(non_null.quantile(0.75)),
            }
        elif dtype in ("categorical", "categorical_numeric", "boolean") and len(non_null) > 0:
            top_values = non_null.value_counts().head(10)
            stats = {
                "top_values": [
                    {"value": str(k), "count": int(v)} for k, v in top_values.items()
                ]
            }
        elif dtype == "datetime" and len(non_null) > 0:
            try:
                parsed = pd.to_datetime(non_null, errors="coerce", format="mixed")
                stats = {
                    "min_date": str(parsed.min()),
                    "max_date": str(parsed.max())
                }
            except Exception:
                pass

        profiles.append({
            "name": col,
            "position": position,
            "dtype": dtype,
            "missing_count": missing,
            "missing_pct": round(missing / n_rows * 100, 2) if n_rows else 0,
            "unique_count": int(series.nunique()),
            "stats": stats,
            "is_likely_id": is_likely_id,
            "is_likely_geo": is_likely_geo
        })

    return profiles


def detect_geo_columns(profiles: list[dict]) -> dict:
    """Tente d'identifier une paire latitude/longitude parmi les colonnes."""
    geo_cols = [p["name"] for p in profiles if p["is_likely_geo"]]
    lat_col = next((c for c in geo_cols if re.search(r"lat", c, re.IGNORECASE)), None)
    lon_col = next((c for c in geo_cols if re.search(r"lon|lng", c, re.IGNORECASE)), None)
    return {"lat_column": lat_col, "lon_column": lon_col, "has_geo": bool(lat_col and lon_col)}
