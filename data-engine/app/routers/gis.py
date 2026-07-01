import os
import json
import tempfile
from fastapi import APIRouter, UploadFile, File, Form, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.auth import get_current_user
from app.config import settings
from app.services.gis import (
    read_shapefile_to_geojson, dataframe_to_geojson,
    compute_bounds, buffer_analysis, spatial_join_count, save_geojson
)

router = APIRouter()


@router.post("/upload-geojson")
async def upload_geojson(
    file: UploadFile = File(...),
    project_id: str = Form(...),
    name: str = Form(None),
    session: AsyncSession = Depends(get_session),
    user: dict = Depends(get_current_user)
):
    """Importe un fichier GeoJSON ou Shapefile et le normalise."""
    ext = os.path.splitext(file.filename)[1].lower()

    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_path = os.path.join(tmp_dir, file.filename)
        with open(tmp_path, "wb") as f:
            f.write(await file.read())

        if ext == ".geojson" or ext == ".json":
            with open(tmp_path, "r", encoding="utf-8") as f:
                geojson = json.load(f)
        elif ext == ".shp":
            geojson = read_shapefile_to_geojson(tmp_path)
        else:
            raise HTTPException(400, f"Format GIS non supporté : {ext}. Utilisez .geojson ou .shp")

        bounds = compute_bounds(geojson)
        feature_count = len(geojson.get("features", []))
        geometry_type = geojson["features"][0]["geometry"]["type"] if feature_count > 0 else "Unknown"
        storage_path = save_geojson(geojson, settings.dataset_dir)

    from uuid import uuid4
    layer_id = uuid4()
    await session.execute(text("""
        INSERT INTO gis_layers (id, project_id, name, geometry_type, feature_count, storage_path, bounds)
        VALUES (:id, :project_id, :name, :geom_type, :count, :path, :bounds)
    """), {
        "id": str(layer_id),
        "project_id": project_id,
        "name": name or file.filename,
        "geom_type": geometry_type,
        "count": feature_count,
        "path": storage_path,
        "bounds": json.dumps(bounds)
    })
    await session.commit()

    return {
        "id": str(layer_id),
        "name": name or file.filename,
        "geometry_type": geometry_type,
        "feature_count": feature_count,
        "bounds": bounds,
        "geojson": geojson  # retourné directement pour affichage immédiat
    }


@router.post("/from-dataset")
async def geojson_from_dataset(
    dataset_id: str = Form(...),
    lat_column: str = Form(...),
    lon_column: str = Form(...),
    project_id: str = Form(...),
    session: AsyncSession = Depends(get_session),
    user: dict = Depends(get_current_user)
):
    """Crée une couche GIS depuis un dataset avec colonnes lat/lon."""
    import pandas as pd
    result = await session.execute(text("SELECT storage_path FROM datasets WHERE id=:id"), {"id": dataset_id})
    row = result.mappings().first()
    if not row:
        raise HTTPException(404, "Dataset introuvable")

    df = pd.read_parquet(row["storage_path"])
    geojson = dataframe_to_geojson(df, lat_column, lon_column)
    bounds = compute_bounds(geojson)
    feature_count = len(geojson.get("features", []))
    storage_path = save_geojson(geojson, settings.dataset_dir)

    from uuid import uuid4
    layer_id = uuid4()
    await session.execute(text("""
        INSERT INTO gis_layers (id, project_id, dataset_id, name, geometry_type, feature_count, storage_path, bounds)
        VALUES (:id, :project_id, :dataset_id, :name, 'Point', :count, :path, :bounds)
    """), {
        "id": str(layer_id),
        "project_id": project_id,
        "dataset_id": dataset_id,
        "name": f"Points ({lat_column}/{lon_column})",
        "count": feature_count,
        "path": storage_path,
        "bounds": json.dumps(bounds)
    })
    await session.commit()

    return {"id": str(layer_id), "feature_count": feature_count, "bounds": bounds, "geojson": geojson}


@router.get("/layers")
async def list_layers(
    project_id: str,
    session: AsyncSession = Depends(get_session),
    user: dict = Depends(get_current_user)
):
    result = await session.execute(text("""
        SELECT id, name, geometry_type, feature_count, bounds, created_at
        FROM gis_layers WHERE project_id=:pid ORDER BY created_at DESC
    """), {"pid": project_id})
    return {"layers": [dict(r) for r in result.mappings().all()]}


@router.get("/layers/{layer_id}/geojson")
async def get_layer_geojson(
    layer_id: str,
    session: AsyncSession = Depends(get_session),
    user: dict = Depends(get_current_user)
):
    result = await session.execute(text("SELECT storage_path FROM gis_layers WHERE id=:id"), {"id": layer_id})
    row = result.mappings().first()
    if not row:
        raise HTTPException(404, "Couche GIS introuvable")
    with open(row["storage_path"], "r", encoding="utf-8") as f:
        geojson = json.load(f)
    return geojson


class BufferRequest(BaseModel):
    layer_id: str
    distance_meters: float


@router.post("/buffer")
async def buffer(req: BufferRequest, session: AsyncSession = Depends(get_session), user: dict = Depends(get_current_user)):
    result = await session.execute(text("SELECT storage_path FROM gis_layers WHERE id=:id"), {"id": req.layer_id})
    row = result.mappings().first()
    if not row:
        raise HTTPException(404, "Couche GIS introuvable")
    with open(row["storage_path"], "r") as f:
        geojson = json.load(f)
    buffered = buffer_analysis(geojson, req.distance_meters)
    return buffered


@router.delete("/layers/{layer_id}")
async def delete_layer(layer_id: str, session: AsyncSession = Depends(get_session), user: dict = Depends(get_current_user)):
    result = await session.execute(text("SELECT storage_path FROM gis_layers WHERE id=:id"), {"id": layer_id})
    row = result.mappings().first()
    if row and row["storage_path"] and os.path.exists(row["storage_path"]):
        os.unlink(row["storage_path"])
    await session.execute(text("DELETE FROM gis_layers WHERE id=:id"), {"id": layer_id})
    await session.commit()
    return {"message": "Couche supprimée"}
