import os
import json
import shutil
import tempfile
from uuid import uuid4, UUID
from fastapi import APIRouter, UploadFile, File, Form, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.auth import get_current_user
from app.config import settings
from app.services.ingestion import read_any_tabular, extract_zip_archive, save_as_parquet, SUPPORTED_EXTENSIONS
from app.services.profiling import profile_dataset, detect_geo_columns
from app.services.quality import run_full_quality_check

router = APIRouter()


@router.post("/upload")
async def upload_dataset(
    file: UploadFile = File(...),
    project_id: str = Form(...),
    session: AsyncSession = Depends(get_session),
    user: dict = Depends(get_current_user)
):
    """Importe un fichier de données unique (CSV, Excel, SPSS, Stata, Parquet...)."""
    ext = os.path.splitext(file.filename)[1].lower()

    if ext == ".zip":
        return await _handle_zip_upload(file, project_id, session, user)

    if ext not in SUPPORTED_EXTENSIONS:
        raise HTTPException(400, f"Format non supporté : {ext}")

    with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp:
        content = await file.read()
        tmp.write(content)
        tmp_path = tmp.name

    try:
        dataset = await _ingest_file(tmp_path, file.filename, project_id, session, user)
        return dataset
    finally:
        os.unlink(tmp_path)


async def _handle_zip_upload(file: UploadFile, project_id: str, session: AsyncSession, user: dict):
    """Extrait un ZIP, détecte les datasets qu'il contient, les importe tous."""
    with tempfile.TemporaryDirectory() as tmp_dir:
        zip_path = os.path.join(tmp_dir, file.filename)
        with open(zip_path, "wb") as f:
            f.write(await file.read())

        extract_dir = os.path.join(tmp_dir, "extracted")
        found_files = extract_zip_archive(zip_path, extract_dir)

        datasets_found = [f for f in found_files if f["kind"] == "dataset"]
        documents_found = [f for f in found_files if f["kind"] == "document"]

        imported = []
        errors = []

        for f in datasets_found:
            try:
                ds = await _ingest_file(f["path"], f["name"], project_id, session, user)
                imported.append(ds)
            except Exception as e:
                errors.append({"file": f["name"], "error": str(e)})

        return {
            "archive_name": file.filename,
            "datasets_imported": imported,
            "documents_found": [{"name": f["name"], "note": "à indexer via le module documents"} for f in documents_found],
            "errors": errors
        }


async def _ingest_file(filepath: str, original_name: str, project_id: str, session: AsyncSession, user: dict) -> dict:
    df, read_meta = read_any_tabular(filepath)

    if len(df) == 0:
        raise ValueError("Le fichier ne contient aucune ligne de données")

    parquet_path = save_as_parquet(df, settings.dataset_dir)

    profiles = profile_dataset(df)
    geo_info = detect_geo_columns(profiles)
    quality = run_full_quality_check(df, profiles)

    dataset_id = uuid4()

    await session.execute(text("""
        INSERT INTO datasets (id, project_id, name, source_filename, source_format, storage_path,
                               row_count, column_count, status, quality_score, uploaded_by, metadata)
        VALUES (:id, :project_id, :name, :filename, :format, :path, :rows, :cols, 'ready', :score, :user_id, :meta)
    """), {
        "id": str(dataset_id),
        "project_id": project_id,
        "name": original_name,
        "filename": original_name,
        "format": read_meta.get("source_format"),
        "path": parquet_path,
        "rows": len(df),
        "cols": len(df.columns),
        "score": quality["quality_score"],
        "user_id": user.get("id"),
        "meta": json.dumps({**read_meta, **geo_info})
    })

    for p in profiles:
        await session.execute(text("""
            INSERT INTO dataset_columns (dataset_id, name, position, dtype, missing_count, missing_pct,
                                          unique_count, stats, is_likely_id, is_likely_geo)
            VALUES (:dataset_id, :name, :position, :dtype, :missing, :missing_pct, :unique, :stats, :is_id, :is_geo)
        """), {
            "dataset_id": str(dataset_id),
            "name": p["name"],
            "position": p["position"],
            "dtype": p["dtype"],
            "missing": p["missing_count"],
            "missing_pct": p["missing_pct"],
            "unique": p["unique_count"],
            "stats": json.dumps(p["stats"]),
            "is_id": p["is_likely_id"],
            "is_geo": p["is_likely_geo"]
        })

    for issue in quality["issues"]:
        await session.execute(text("""
            INSERT INTO dataset_quality_issues (dataset_id, issue_type, severity, column_name, description, affected_rows, sample_row_ids)
            VALUES (:dataset_id, :type, :severity, :col, :desc, :rows, :samples)
        """), {
            "dataset_id": str(dataset_id),
            "type": issue["issue_type"],
            "severity": issue["severity"],
            "col": issue.get("column_name"),
            "desc": issue["description"],
            "rows": issue["affected_rows"],
            "samples": json.dumps([str(s) for s in issue.get("sample_row_ids", [])])
        })

    await session.commit()

    return {
        "id": str(dataset_id),
        "name": original_name,
        "row_count": len(df),
        "column_count": len(df.columns),
        "quality_score": quality["quality_score"],
        "quality_summary": quality["summary"],
        "geo_detected": geo_info["has_geo"]
    }


@router.get("/")
async def list_datasets(
    project_id: str,
    session: AsyncSession = Depends(get_session),
    user: dict = Depends(get_current_user)
):
    result = await session.execute(text("""
        SELECT id, name, source_format, row_count, column_count, status, quality_score, created_at
        FROM datasets WHERE project_id = :pid ORDER BY created_at DESC
    """), {"pid": project_id})
    rows = result.mappings().all()
    return {"datasets": [dict(r) for r in rows]}


@router.get("/{dataset_id}")
async def get_dataset(
    dataset_id: str,
    session: AsyncSession = Depends(get_session),
    user: dict = Depends(get_current_user)
):
    ds_result = await session.execute(text("SELECT * FROM datasets WHERE id = :id"), {"id": dataset_id})
    dataset = ds_result.mappings().first()
    if not dataset:
        raise HTTPException(404, "Dataset introuvable")

    cols_result = await session.execute(text("""
        SELECT * FROM dataset_columns WHERE dataset_id = :id ORDER BY position
    """), {"id": dataset_id})
    columns = cols_result.mappings().all()

    issues_result = await session.execute(text("""
        SELECT * FROM dataset_quality_issues WHERE dataset_id = :id ORDER BY severity
    """), {"id": dataset_id})
    issues = issues_result.mappings().all()

    return {
        "dataset": dict(dataset),
        "columns": [dict(c) for c in columns],
        "quality_issues": [dict(i) for i in issues]
    }


@router.get("/{dataset_id}/preview")
async def preview_dataset(
    dataset_id: str,
    rows: int = 50,
    session: AsyncSession = Depends(get_session),
    user: dict = Depends(get_current_user)
):
    import pandas as pd

    ds_result = await session.execute(text("SELECT storage_path FROM datasets WHERE id = :id"), {"id": dataset_id})
    row = ds_result.mappings().first()
    if not row:
        raise HTTPException(404, "Dataset introuvable")

    df = pd.read_parquet(row["storage_path"])
    preview = df.head(min(rows, settings.max_rows_preview))

    return {
        "columns": preview.columns.tolist(),
        "rows": json.loads(preview.to_json(orient="records", date_format="iso")),
        "total_rows": len(df)
    }


@router.delete("/{dataset_id}")
async def delete_dataset(
    dataset_id: str,
    session: AsyncSession = Depends(get_session),
    user: dict = Depends(get_current_user)
):
    result = await session.execute(text("SELECT storage_path FROM datasets WHERE id = :id"), {"id": dataset_id})
    row = result.mappings().first()
    if row and row["storage_path"] and os.path.exists(row["storage_path"]):
        os.unlink(row["storage_path"])

    await session.execute(text("DELETE FROM datasets WHERE id = :id"), {"id": dataset_id})
    await session.commit()
    return {"message": "Dataset supprimé"}
