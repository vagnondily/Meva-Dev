import json
from uuid import uuid4
import pandas as pd
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.auth import get_current_user
from app.services import statistics as stats_service

router = APIRouter()


async def _load_dataframe(dataset_id: str, session: AsyncSession) -> pd.DataFrame:
    result = await session.execute(text("SELECT storage_path FROM datasets WHERE id = :id"), {"id": dataset_id})
    row = result.mappings().first()
    if not row:
        raise HTTPException(404, "Dataset introuvable")
    return pd.read_parquet(row["storage_path"])


async def _save_analysis(dataset_id: str, project_id: str, analysis_type: str, config: dict, result: dict, user_id: str, session: AsyncSession) -> str:
    analysis_id = uuid4()
    await session.execute(text("""
        INSERT INTO analyses (id, dataset_id, project_id, analysis_type, config, result, created_by)
        VALUES (:id, :dataset_id, :project_id, :type, :config, :result, :user_id)
    """), {
        "id": str(analysis_id),
        "dataset_id": dataset_id,
        "project_id": project_id,
        "type": analysis_type,
        "config": json.dumps(config),
        "result": json.dumps(result),
        "user_id": user_id
    })
    await session.commit()
    return str(analysis_id)


class DescriptiveRequest(BaseModel):
    dataset_id: str
    project_id: str
    columns: list[str]


@router.post("/descriptive")
async def descriptive(req: DescriptiveRequest, session: AsyncSession = Depends(get_session), user: dict = Depends(get_current_user)):
    df = await _load_dataframe(req.dataset_id, session)
    result = stats_service.descriptive_stats(df, req.columns)
    analysis_id = await _save_analysis(req.dataset_id, req.project_id, "descriptive", req.dict(), result, user.get("id"), session)
    return {"analysis_id": analysis_id, "result": result}


class CrosstabRequest(BaseModel):
    dataset_id: str
    project_id: str
    row_column: str
    col_column: str
    normalize: str | None = None


@router.post("/crosstab")
async def crosstab(req: CrosstabRequest, session: AsyncSession = Depends(get_session), user: dict = Depends(get_current_user)):
    df = await _load_dataframe(req.dataset_id, session)
    try:
        result = stats_service.crosstab(df, req.row_column, req.col_column, req.normalize)
    except Exception as e:
        raise HTTPException(400, str(e))
    analysis_id = await _save_analysis(req.dataset_id, req.project_id, "crosstab", req.dict(), result, user.get("id"), session)
    return {"analysis_id": analysis_id, "result": result}


class CorrelationRequest(BaseModel):
    dataset_id: str
    project_id: str
    columns: list[str]
    method: str = "pearson"


@router.post("/correlation")
async def correlation(req: CorrelationRequest, session: AsyncSession = Depends(get_session), user: dict = Depends(get_current_user)):
    df = await _load_dataframe(req.dataset_id, session)
    result = stats_service.correlation_matrix(df, req.columns, req.method)
    analysis_id = await _save_analysis(req.dataset_id, req.project_id, "correlation", req.dict(), result, user.get("id"), session)
    return {"analysis_id": analysis_id, "result": result}


class RegressionRequest(BaseModel):
    dataset_id: str
    project_id: str
    target: str
    predictors: list[str]
    type: str = "linear"  # linear | logistic


@router.post("/regression")
async def regression(req: RegressionRequest, session: AsyncSession = Depends(get_session), user: dict = Depends(get_current_user)):
    df = await _load_dataframe(req.dataset_id, session)
    try:
        if req.type == "logistic":
            result = stats_service.logistic_regression(df, req.target, req.predictors)
        else:
            result = stats_service.linear_regression(df, req.target, req.predictors)
    except Exception as e:
        raise HTTPException(400, str(e))
    analysis_id = await _save_analysis(req.dataset_id, req.project_id, "regression", req.dict(), result, user.get("id"), session)
    return {"analysis_id": analysis_id, "result": result}


class HypothesisTestRequest(BaseModel):
    dataset_id: str
    project_id: str
    value_column: str
    group_column: str
    test: str = "t_test"  # t_test | anova


@router.post("/hypothesis-test")
async def hypothesis_test(req: HypothesisTestRequest, session: AsyncSession = Depends(get_session), user: dict = Depends(get_current_user)):
    df = await _load_dataframe(req.dataset_id, session)
    try:
        if req.test == "anova":
            result = stats_service.anova(df, req.value_column, req.group_column)
        else:
            result = stats_service.t_test(df, req.value_column, req.group_column)
    except Exception as e:
        raise HTTPException(400, str(e))
    analysis_id = await _save_analysis(req.dataset_id, req.project_id, "hypothesis_test", req.dict(), result, user.get("id"), session)
    return {"analysis_id": analysis_id, "result": result}


class TimeseriesRequest(BaseModel):
    dataset_id: str
    project_id: str
    date_column: str
    value_column: str
    freq: str = "M"


@router.post("/timeseries")
async def timeseries(req: TimeseriesRequest, session: AsyncSession = Depends(get_session), user: dict = Depends(get_current_user)):
    df = await _load_dataframe(req.dataset_id, session)
    try:
        result = stats_service.timeseries_analysis(df, req.date_column, req.value_column, req.freq)
    except Exception as e:
        raise HTTPException(400, str(e))
    analysis_id = await _save_analysis(req.dataset_id, req.project_id, "timeseries", req.dict(), result, user.get("id"), session)
    return {"analysis_id": analysis_id, "result": result}


class ForecastRequest(BaseModel):
    dataset_id: str
    project_id: str
    date_column: str
    value_column: str
    periods: int = 6
    freq: str = "M"


@router.post("/forecast")
async def forecast(req: ForecastRequest, session: AsyncSession = Depends(get_session), user: dict = Depends(get_current_user)):
    df = await _load_dataframe(req.dataset_id, session)
    try:
        result = stats_service.forecast_simple(df, req.date_column, req.value_column, req.periods, req.freq)
    except Exception as e:
        raise HTTPException(400, str(e))
    analysis_id = await _save_analysis(req.dataset_id, req.project_id, "forecast", req.dict(), result, user.get("id"), session)
    return {"analysis_id": analysis_id, "result": result}


class ClusterRequest(BaseModel):
    dataset_id: str
    project_id: str
    columns: list[str]
    n_clusters: int = 3


@router.post("/cluster")
async def cluster(req: ClusterRequest, session: AsyncSession = Depends(get_session), user: dict = Depends(get_current_user)):
    df = await _load_dataframe(req.dataset_id, session)
    try:
        result = stats_service.kmeans_clustering(df, req.columns, req.n_clusters)
    except Exception as e:
        raise HTTPException(400, str(e))
    analysis_id = await _save_analysis(req.dataset_id, req.project_id, "cluster", req.dict(), result, user.get("id"), session)
    return {"analysis_id": analysis_id, "result": result}


class PCARequest(BaseModel):
    dataset_id: str
    project_id: str
    columns: list[str]
    n_components: int = 2


@router.post("/pca")
async def pca(req: PCARequest, session: AsyncSession = Depends(get_session), user: dict = Depends(get_current_user)):
    df = await _load_dataframe(req.dataset_id, session)
    try:
        result = stats_service.pca_analysis(df, req.columns, req.n_components)
    except Exception as e:
        raise HTTPException(400, str(e))
    analysis_id = await _save_analysis(req.dataset_id, req.project_id, "pca", req.dict(), result, user.get("id"), session)
    return {"analysis_id": analysis_id, "result": result}


@router.get("/history")
async def analysis_history(
    dataset_id: str | None = None,
    project_id: str | None = None,
    session: AsyncSession = Depends(get_session),
    user: dict = Depends(get_current_user)
):
    query = "SELECT id, dataset_id, analysis_type, created_at FROM analyses WHERE 1=1"
    params = {}
    if dataset_id:
        query += " AND dataset_id = :dataset_id"
        params["dataset_id"] = dataset_id
    if project_id:
        query += " AND project_id = :project_id"
        params["project_id"] = project_id
    query += " ORDER BY created_at DESC LIMIT 50"

    result = await session.execute(text(query), params)
    return {"analyses": [dict(r) for r in result.mappings().all()]}
