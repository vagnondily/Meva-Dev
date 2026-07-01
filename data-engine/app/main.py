"""MEVA Data Engine — FastAPI microservice pour l'analyse de données."""
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import datasets, statistics, gis, project_dashboard
from app.db import engine


@asynccontextmanager
async def lifespan(app: FastAPI):
    os.makedirs(os.getenv("UPLOAD_DIR", "/app/uploads"), exist_ok=True)
    os.makedirs(os.getenv("DATASET_DIR", "/app/datasets"), exist_ok=True)
    yield
    await engine.dispose()


app = FastAPI(
    title="MEVA Data Engine",
    description="Moteur d'analyse de données : import universel, statistiques, GIS",
    version="1.0.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(datasets.router,           prefix="/datasets",           tags=["Datasets"])
app.include_router(statistics.router,         prefix="/statistics",         tags=["Statistics"])
app.include_router(gis.router,                prefix="/gis",                tags=["GIS"])
app.include_router(project_dashboard.router,  prefix="/project-dashboard",  tags=["Project Dashboard"])


@app.get("/health")
async def health():
    return {"status": "ok", "service": "data-engine"}


@app.get("/")
async def root():
    return {"service": "MEVA Data Engine", "version": "1.0.0"}
