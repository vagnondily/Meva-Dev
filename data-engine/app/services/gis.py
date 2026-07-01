"""
Service GIS : lecture de Shapefile/GeoJSON, génération de GeoJSON normalisé,
calculs spatiaux simples (buffer, jointure spatiale, bounding box).
"""
import json
import os
from uuid import uuid4
import pandas as pd
import geopandas as gpd
from shapely.geometry import Point


def dataframe_to_geojson(df: pd.DataFrame, lat_col: str, lon_col: str, properties_cols: list[str] | None = None) -> dict:
    """Convertit un DataFrame avec colonnes lat/lon en GeoJSON FeatureCollection."""
    data = df.copy()
    data[lat_col] = pd.to_numeric(data[lat_col], errors="coerce")
    data[lon_col] = pd.to_numeric(data[lon_col], errors="coerce")
    data = data.dropna(subset=[lat_col, lon_col])

    # Filtre les coordonnées hors plage valide
    data = data[(data[lat_col].between(-90, 90)) & (data[lon_col].between(-180, 180))]

    props_cols = properties_cols or [c for c in data.columns if c not in (lat_col, lon_col)]

    features = []
    for _, row in data.iterrows():
        properties = {col: (None if pd.isna(row[col]) else _safe_value(row[col])) for col in props_cols}
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [row[lon_col], row[lat_col]]},
            "properties": properties
        })

    return {"type": "FeatureCollection", "features": features}


def _safe_value(v):
    if isinstance(v, (int, float, str, bool)):
        return v
    return str(v)


def read_shapefile_to_geojson(filepath: str) -> dict:
    """Lit un Shapefile (.shp, doit être accompagné de .dbf/.shx) et retourne du GeoJSON."""
    gdf = gpd.read_file(filepath)
    if gdf.crs and gdf.crs.to_epsg() != 4326:
        gdf = gdf.to_crs(epsg=4326)
    return json.loads(gdf.to_json())


def compute_bounds(geojson: dict) -> list[float] | None:
    """Calcule la bounding box [minLon, minLat, maxLon, maxLat] d'un FeatureCollection."""
    if not geojson.get("features"):
        return None

    gdf = gpd.GeoDataFrame.from_features(geojson["features"])
    if gdf.empty:
        return None

    bounds = gdf.total_bounds  # [minx, miny, maxx, maxy]
    return [float(b) for b in bounds]


def buffer_analysis(geojson: dict, distance_meters: float) -> dict:
    """Crée une zone tampon autour de chaque géométrie (reprojection métrique puis retour en WGS84)."""
    gdf = gpd.GeoDataFrame.from_features(geojson["features"], crs="EPSG:4326")
    gdf_metric = gdf.to_crs(epsg=3857)  # projection métrique (Web Mercator)
    gdf_metric["geometry"] = gdf_metric.geometry.buffer(distance_meters)
    gdf_buffered = gdf_metric.to_crs(epsg=4326)
    return json.loads(gdf_buffered.to_json())


def spatial_join_count(points_geojson: dict, polygons_geojson: dict, polygon_name_field: str) -> list[dict]:
    """Compte le nombre de points tombant dans chaque polygone (ex: points de collecte par région)."""
    points_gdf = gpd.GeoDataFrame.from_features(points_geojson["features"], crs="EPSG:4326")
    polygons_gdf = gpd.GeoDataFrame.from_features(polygons_geojson["features"], crs="EPSG:4326")

    joined = gpd.sjoin(points_gdf, polygons_gdf, how="inner", predicate="within")
    counts = joined.groupby(polygon_name_field).size().reset_index(name="count")

    return counts.to_dict(orient="records")


def save_geojson(geojson: dict, dataset_dir: str) -> str:
    os.makedirs(dataset_dir, exist_ok=True)
    filename = f"{uuid4()}.geojson"
    path = os.path.join(dataset_dir, filename)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(geojson, f)
    return path
