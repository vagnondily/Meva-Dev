"""
Service d'ingestion universelle.
Convertit tout format supporté vers un DataFrame pandas, puis normalise
en Parquet (format colonne rapide, idéal pour le re-traitement ultérieur).
"""
import os
import json
import zipfile
import tempfile
import chardet
import pandas as pd
from pathlib import Path
from uuid import uuid4

SUPPORTED_EXTENSIONS = {
    ".csv", ".tsv", ".xlsx", ".xls", ".sav", ".dta",
    ".parquet", ".feather", ".json", ".geojson"
}


def detect_encoding(filepath: str, sample_size: int = 100_000) -> str:
    with open(filepath, "rb") as f:
        raw = f.read(sample_size)
    result = chardet.detect(raw)
    return result.get("encoding") or "utf-8"


def read_any_tabular(filepath: str) -> tuple[pd.DataFrame, dict]:
    """
    Lit n'importe quel format tabulaire supporté et retourne
    (dataframe, métadonnées de lecture).
    """
    ext = Path(filepath).suffix.lower()
    meta = {"source_format": ext.lstrip(".")}

    if ext == ".csv":
        encoding = detect_encoding(filepath)
        meta["encoding"] = encoding
        # Détection automatique du séparateur
        sep = _detect_separator(filepath, encoding)
        meta["separator"] = sep
        df = pd.read_csv(filepath, encoding=encoding, sep=sep, low_memory=False)

    elif ext == ".tsv":
        encoding = detect_encoding(filepath)
        meta["encoding"] = encoding
        df = pd.read_csv(filepath, encoding=encoding, sep="\t", low_memory=False)

    elif ext in (".xlsx", ".xls"):
        df = pd.read_excel(filepath, engine="openpyxl" if ext == ".xlsx" else "xlrd")

    elif ext == ".sav":
        import pyreadstat
        df, sav_meta = pyreadstat.read_sav(filepath)
        meta["variable_labels"] = sav_meta.column_names_to_labels
        meta["value_labels"] = {k: v for k, v in (sav_meta.variable_value_labels or {}).items()}

    elif ext == ".dta":
        import pyreadstat
        df, dta_meta = pyreadstat.read_dta(filepath)
        meta["variable_labels"] = dta_meta.column_names_to_labels

    elif ext == ".parquet":
        df = pd.read_parquet(filepath)

    elif ext == ".feather":
        df = pd.read_feather(filepath)

    elif ext in (".json",):
        df = pd.read_json(filepath)

    elif ext == ".geojson":
        import geopandas as gpd
        gdf = gpd.read_file(filepath)
        meta["is_geo"] = True
        meta["crs"] = str(gdf.crs)
        df = pd.DataFrame(gdf.drop(columns="geometry"))
        df["_geometry_wkt"] = gdf.geometry.apply(lambda g: g.wkt if g else None)

    else:
        raise ValueError(f"Format non supporté : {ext}")

    # Nettoyage des noms de colonnes
    df.columns = [str(c).strip() for c in df.columns]
    meta["rows"] = len(df)
    meta["columns"] = len(df.columns)

    return df, meta


def _detect_separator(filepath: str, encoding: str) -> str:
    with open(filepath, "r", encoding=encoding, errors="ignore") as f:
        first_line = f.readline()
    candidates = [",", ";", "\t", "|"]
    counts = {c: first_line.count(c) for c in candidates}
    best = max(counts, key=counts.get)
    return best if counts[best] > 0 else ","


def extract_zip_archive(zip_path: str, extract_dir: str) -> list[dict]:
    """
    Extrait un ZIP et identifie les fichiers de données qu'il contient.
    Retourne une liste de descripteurs {path, type, name}.
    """
    os.makedirs(extract_dir, exist_ok=True)
    found = []

    with zipfile.ZipFile(zip_path, "r") as zf:
        zf.extractall(extract_dir)

    for root, _, files in os.walk(extract_dir):
        for fname in files:
            ext = Path(fname).suffix.lower()
            full_path = os.path.join(root, fname)

            if ext in SUPPORTED_EXTENSIONS:
                kind = "dataset"
            elif ext in (".pdf", ".docx", ".doc", ".pptx", ".txt", ".md"):
                kind = "document"
            elif fname.lower().endswith("form.xlsx") or "xlsform" in fname.lower():
                kind = "xlsform"
            else:
                continue

            found.append({
                "path": full_path,
                "name": fname,
                "kind": kind,
                "extension": ext
            })

    return found


def save_as_parquet(df: pd.DataFrame, dataset_dir: str) -> str:
    """Normalise un DataFrame en Parquet pour un re-traitement rapide ultérieur."""
    os.makedirs(dataset_dir, exist_ok=True)
    filename = f"{uuid4()}.parquet"
    path = os.path.join(dataset_dir, filename)

    # Conversion des types non sérialisables (ex: colonnes mixtes)
    df_safe = df.copy()
    for col in df_safe.columns:
        if df_safe[col].dtype == "object":
            try:
                df_safe[col] = df_safe[col].astype(str).replace("nan", None)
            except Exception:
                pass

    df_safe.to_parquet(path, index=False, compression="snappy")
    return path
