"""
data_ingest_service.py

Microservice Python (FastAPI) dédié au parsing de fichiers de données
pour l'analyse avancée MEVA. Appelé par le backend Node/Fastify via
HTTP interne — séparé du backend principal car pyreadstat / pandas
sont plus naturels en Python.

Formats supportés :
  - .zip   -> décompression puis traitement récursif de chaque fichier
  - .sav   -> SPSS (via pyreadstat, conserve labels de variables/valeurs)
  - .dta   -> Stata (via pyreadstat)
  - .xlsx  -> Excel (via pandas/openpyxl, une table par feuille)
  - .csv / .tsv -> détection automatique du séparateur
  - .json  -> aplati en table si structure liste d'objets

Pipeline :
  1. Réception du fichier -> stockage brut
  2. Extraction (si zip) -> liste de fichiers de données
  3. Pour chaque fichier : parsing -> DataFrame + labels éventuels
  4. Profiling automatique de chaque variable (type, % manquants, stats)
  5. Sauvegarde en Parquet (lecture rapide) + retour du profil JSON
     au backend Node, qui persiste dans dataset_tables / dataset_variables
"""

import json
import shutil
import zipfile
from pathlib import Path
from typing import Any

import pandas as pd
import pyreadstat
from fastapi import FastAPI, UploadFile, HTTPException
from pydantic import BaseModel

app = FastAPI(title="MEVA Data Ingest Service")

STORAGE_ROOT = Path("/data/meva/datasets")
STORAGE_ROOT.mkdir(parents=True, exist_ok=True)

SUPPORTED_EXTENSIONS = {".sav", ".dta", ".xlsx", ".xls", ".csv", ".tsv", ".json"}


class TableProfile(BaseModel):
    table_name: str
    source_format: str
    row_count: int
    column_count: int
    storage_path_parquet: str
    variables: list[dict[str, Any]]


class DatasetProfile(BaseModel):
    dataset_id: str
    tables: list[TableProfile]
    warnings: list[str] = []


# ---------------------------------------------------------------
# Extraction
# ---------------------------------------------------------------
def extract_if_zip(file_path: Path, workdir: Path) -> list[Path]:
    if file_path.suffix.lower() != ".zip":
        return [file_path]

    extracted: list[Path] = []
    with zipfile.ZipFile(file_path, "r") as zf:
        # Sécurité : refuse les chemins qui sortiraient du dossier cible
        for member in zf.namelist():
            member_path = (workdir / member).resolve()
            if not str(member_path).startswith(str(workdir.resolve())):
                raise HTTPException(400, f"Chemin suspect dans l'archive: {member}")
        zf.extractall(workdir)

    for p in workdir.rglob("*"):
        if p.is_file() and p.suffix.lower() in SUPPORTED_EXTENSIONS:
            extracted.append(p)
    return extracted


# ---------------------------------------------------------------
# Parsing par format
# ---------------------------------------------------------------
def load_table(path: Path) -> tuple[pd.DataFrame, dict[str, str], dict[str, dict]]:
    """Retourne (dataframe, variable_labels, value_labels_by_column)."""
    ext = path.suffix.lower()

    if ext == ".sav":
        df, meta = pyreadstat.read_sav(str(path))
        return df, dict(zip(meta.column_names, meta.column_labels)), meta.variable_value_labels

    if ext == ".dta":
        df, meta = pyreadstat.read_dta(str(path))
        return df, dict(zip(meta.column_names, meta.column_labels)), meta.variable_value_labels

    if ext in (".xlsx", ".xls"):
        df = pd.read_excel(path)
        return df, {}, {}

    if ext == ".csv":
        df = pd.read_csv(path, sep=None, engine="python")
        return df, {}, {}

    if ext == ".tsv":
        df = pd.read_csv(path, sep="\t")
        return df, {}, {}

    if ext == ".json":
        raw = json.loads(path.read_text())
        # Cas courant : liste d'objets (export KoBo/ODK notamment)
        records = raw if isinstance(raw, list) else raw.get("results", raw.get("data", [raw]))
        df = pd.json_normalize(records)
        return df, {}, {}

    raise HTTPException(400, f"Format non supporté: {ext}")


# ---------------------------------------------------------------
# Profiling automatique
# ---------------------------------------------------------------
def profile_column(series: pd.Series, label: str | None, value_labels: dict | None) -> dict:
    n = len(series)
    missing = int(series.isna().sum())
    missing_pct = round(100 * missing / n, 2) if n else 0.0

    if pd.api.types.is_numeric_dtype(series):
        data_type = "numeric"
        clean = series.dropna()
        summary_stats = {
            "mean": round(float(clean.mean()), 3) if len(clean) else None,
            "sd": round(float(clean.std()), 3) if len(clean) else None,
            "min": float(clean.min()) if len(clean) else None,
            "max": float(clean.max()) if len(clean) else None,
            "n": int(len(clean)),
        }
    elif pd.api.types.is_datetime64_any_dtype(series):
        data_type = "date"
        summary_stats = {}
    else:
        # Catégoriel si peu de valeurs uniques par rapport au total, sinon texte libre
        nunique = series.nunique(dropna=True)
        data_type = "categorical" if (n and nunique / n < 0.5 and nunique <= 50) else "text"
        top = series.value_counts(dropna=True).head(5)
        summary_stats = {"top_categories": [{"value": str(k), "count": int(v)} for k, v in top.items()]}

    return {
        "variable_name": series.name,
        "variable_label": label,
        "data_type": data_type,
        "value_labels": value_labels or None,
        "missing_count": missing,
        "missing_pct": missing_pct,
        "summary_stats": summary_stats,
    }


# ---------------------------------------------------------------
# Endpoint principal
# ---------------------------------------------------------------
@app.post("/ingest/{dataset_id}", response_model=DatasetProfile)
async def ingest_dataset(dataset_id: str, file: UploadFile):
    workdir = STORAGE_ROOT / dataset_id
    workdir.mkdir(parents=True, exist_ok=True)

    raw_path = workdir / file.filename
    with raw_path.open("wb") as f:
        shutil.copyfileobj(file.file, f)

    warnings: list[str] = []
    try:
        files_to_process = extract_if_zip(raw_path, workdir)
    except zipfile.BadZipFile:
        raise HTTPException(400, "Archive zip invalide ou corrompue")

    if not files_to_process:
        raise HTTPException(400, "Aucun fichier de données reconnu dans l'archive")

    tables: list[TableProfile] = []
    for data_file in files_to_process:
        try:
            df, labels, value_labels = load_table(data_file)
        except Exception as exc:  # on isole l'échec d'un fichier, pas tout le batch
            warnings.append(f"{data_file.name}: échec du parsing ({exc})")
            continue

        variables = [
            profile_column(df[col], labels.get(col), value_labels.get(col))
            for col in df.columns
        ]

        parquet_path = workdir / f"{data_file.stem}.parquet"
        df.to_parquet(parquet_path, index=False)

        tables.append(
            TableProfile(
                table_name=data_file.stem,
                source_format=data_file.suffix.lower().lstrip("."),
                row_count=len(df),
                column_count=len(df.columns),
                storage_path_parquet=str(parquet_path),
                variables=variables,
            )
        )

    return DatasetProfile(dataset_id=dataset_id, tables=tables, warnings=warnings)


@app.get("/health")
async def health():
    return {"status": "ok"}


# ---------------------------------------------------------------
# Extraction de texte (PDF / DOCX) — utilisé par la route Node
# /api/knowledge/documents pour "Formation MEVA"
# ---------------------------------------------------------------
@app.post("/extract-text")
async def extract_text(file: UploadFile):
    ext = Path(file.filename).suffix.lower()
    content = await file.read()

    if ext == ".pdf":
        import io
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(content))
        text = "\n\n".join(page.extract_text() or "" for page in reader.pages)
        return {"text": text}

    if ext == ".docx":
        import io
        from docx import Document

        doc = Document(io.BytesIO(content))
        text = "\n".join(p.text for p in doc.paragraphs)
        return {"text": text}

    raise HTTPException(400, f"Extraction de texte non supportée pour {ext}")
