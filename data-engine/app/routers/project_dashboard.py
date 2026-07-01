"""
Dashboard analytique par projet.
Génère automatiquement des statistiques descriptives sur tous les datasets
du projet, produit des commentaires textuels IA et des infographies HTML.
"""
import json
import os
import httpx
import pandas as pd
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.auth import get_current_user
from app.services.statistics import descriptive_stats
from app.services.profiling import profile_dataset
from app.services.infographics import generate_dataset_infographic_html

router = APIRouter()

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://host-gateway:11434")
DEFAULT_MODEL = os.getenv("OLLAMA_DEFAULT_MODEL", "qwen2.5:7b")


@router.get("/{project_id}/summary")
async def project_dashboard_summary(
    project_id: str,
    session: AsyncSession = Depends(get_session),
    user: dict = Depends(get_current_user)
):
    """
    Retourne un résumé analytique de tous les datasets du projet :
    - profil par dataset (lignes, colonnes, score qualité)
    - statistiques descriptives clés pour chaque dataset
    - liste des analyses déjà effectuées
    """
    # Datasets du projet
    ds_result = await session.execute(text("""
        SELECT id, name, source_format, row_count, column_count, status, quality_score, metadata
        FROM datasets WHERE project_id=:pid AND status='ready' ORDER BY created_at DESC
    """), {"pid": project_id})
    datasets = [dict(r) for r in ds_result.mappings().all()]

    # Indicateurs du projet
    ind_result = await session.execute(text("""
        SELECT i.name, i.unit, i.target,
               (SELECT value FROM indicator_values WHERE indicator_id=i.id ORDER BY collected_at DESC LIMIT 1) as latest_value
        FROM indicators i WHERE project_id=:pid
    """), {"pid": project_id})
    indicators = [dict(r) for r in ind_result.mappings().all()]

    # Alertes non acquittées
    alerts_result = await session.execute(text("""
        SELECT severity, COUNT(*) as count FROM alerts
        WHERE project_id=:pid AND acknowledged=FALSE GROUP BY severity
    """), {"pid": project_id})
    alerts = [dict(r) for r in alerts_result.mappings().all()]

    # Analyses existantes
    analyses_result = await session.execute(text("""
        SELECT analysis_type, COUNT(*) as count FROM analyses
        WHERE project_id=:pid GROUP BY analysis_type
    """), {"pid": project_id})
    analyses_summary = [dict(r) for r in analyses_result.mappings().all()]

    # Quick stats sur chaque dataset (sans tout recharger)
    dataset_previews = []
    for ds in datasets[:5]:  # max 5 datasets pour la vue rapide
        cols_result = await session.execute(text("""
            SELECT name, dtype, missing_pct, stats FROM dataset_columns
            WHERE dataset_id=:id ORDER BY position LIMIT 20
        """), {"id": ds["id"]})
        columns = [dict(r) for r in cols_result.mappings().all()]

        issues_result = await session.execute(text("""
            SELECT severity, COUNT(*) as count FROM dataset_quality_issues
            WHERE dataset_id=:id GROUP BY severity
        """), {"id": ds["id"]})
        issues = [dict(r) for r in issues_result.mappings().all()]

        dataset_previews.append({
            **ds,
            "columns_preview": columns,
            "quality_issues_summary": issues
        })

    return {
        "project_id": project_id,
        "datasets": dataset_previews,
        "indicators": indicators,
        "alerts": alerts,
        "analyses_summary": analyses_summary,
        "datasets_count": len(datasets)
    }


@router.get("/{project_id}/dataset/{dataset_id}/auto-stats")
async def dataset_auto_stats(
    project_id: str,
    dataset_id: str,
    session: AsyncSession = Depends(get_session),
    user: dict = Depends(get_current_user)
):
    """
    Calcule automatiquement les statistiques complètes d'un dataset
    et génère un commentaire textuel IA expliquant les résultats.
    """
    # Charger le dataset
    ds_result = await session.execute(text("SELECT * FROM datasets WHERE id=:id AND project_id=:pid"),
                                       {"id": dataset_id, "pid": project_id})
    ds = ds_result.mappings().first()
    if not ds:
        raise HTTPException(404, "Dataset introuvable dans ce projet")

    df = pd.read_parquet(ds["storage_path"])
    profiles = profile_dataset(df)

    numeric_cols = [p["name"] for p in profiles if p["dtype"] == "numeric"]
    cat_cols = [p["name"] for p in profiles if p["dtype"] in ("categorical", "boolean")]

    # Stats descriptives
    stats_columns = (numeric_cols + cat_cols)[:15]  # limite pour performance
    stats = descriptive_stats(df, stats_columns) if stats_columns else {}

    # Récupérer les issues qualité
    issues_result = await session.execute(text("""
        SELECT issue_type, severity, column_name, description, affected_rows
        FROM dataset_quality_issues WHERE dataset_id=:id ORDER BY severity
    """), {"id": dataset_id})
    quality_issues = [dict(r) for r in issues_result.mappings().all()]

    # Récupérer le style du projet et les exemples d'entraînement
    style_result = await session.execute(text(
        "SELECT instructions, language FROM project_report_styles WHERE project_id=:pid"
    ), {"pid": project_id})
    style = style_result.mappings().first()

    training_result = await session.execute(text("""
        SELECT user_input, good_response FROM ai_training_examples
        WHERE (project_id=:pid OR project_id IS NULL) AND context_type='analysis'
        ORDER BY created_at DESC LIMIT 5
    """), {"pid": project_id})
    training_examples = [dict(r) for r in training_result.mappings().all()]

    # Générer un commentaire IA
    ai_comment = await _generate_dataset_comment(
        ds=dict(ds), profiles=profiles, stats=stats, quality_issues=quality_issues,
        style=dict(style) if style else {}, training_examples=training_examples
    )

    return {
        "dataset": dict(ds),
        "profiles": profiles,
        "stats": stats,
        "quality_issues": quality_issues,
        "ai_comment": ai_comment,
        "numeric_columns": numeric_cols,
        "categorical_columns": cat_cols
    }


@router.get("/{project_id}/dataset/{dataset_id}/infographic")
async def dataset_infographic(
    project_id: str,
    dataset_id: str,
    session: AsyncSession = Depends(get_session),
    user: dict = Depends(get_current_user)
):
    """
    Génère une infographie HTML interactive (Plotly) pour le dataset.
    Format HTML prioritaire, belle présentation, prêt à partager.
    """
    ds_result = await session.execute(text("SELECT * FROM datasets WHERE id=:id"),
                                       {"id": dataset_id})
    ds = ds_result.mappings().first()
    if not ds:
        raise HTTPException(404, "Dataset introuvable")

    df = pd.read_parquet(ds["storage_path"])
    profiles = profile_dataset(df)

    # Récupérer couleurs et instructions du projet
    style_result = await session.execute(text(
        "SELECT color_palette, report_type, language FROM project_report_styles WHERE project_id=:pid"
    ), {"pid": project_id})
    style = dict(style_result.mappings().first() or {})

    html = generate_dataset_infographic_html(df, profiles, dict(ds), style)
    return {"html": html, "dataset_name": ds["name"]}


async def _generate_dataset_comment(ds: dict, profiles: list, stats: dict,
                                     quality_issues: list, style: dict,
                                     training_examples: list) -> str:
    """Appelle Ollama pour générer un commentaire analytique sur le dataset."""
    lang = style.get("language", "fr")
    instructions = style.get("instructions", "")

    # Construction du contexte stats pour le prompt
    stats_summary = []
    for col, s in list(stats.items())[:8]:
        if s["type"] == "numeric":
            stats_summary.append(f"- {col}: moy={s['mean']:.2f}, min={s['min']:.2f}, max={s['max']:.2f}, manquants={s['missing']}")
        elif s["type"] == "categorical":
            top = s["distribution"][:3] if s.get("distribution") else []
            top_str = ", ".join(f"{t['value']} ({t['pct']}%)" for t in top)
            stats_summary.append(f"- {col}: {s['unique']} valeurs uniques, top: {top_str}")

    quality_summary = []
    for issue in quality_issues[:5]:
        quality_summary.append(f"- [{issue['severity'].upper()}] {issue['description']}")

    # Exemples d'entraînement en few-shot
    few_shot = ""
    if training_examples:
        few_shot = "\n\nEXEMPLES DE STYLE ATTENDU:\n"
        for ex in training_examples[:2]:
            few_shot += f"Q: {ex['user_input']}\nR: {ex['good_response']}\n\n"

    prompt = f"""Tu es MEVA, un expert M&E. Analyse ce dataset et fournis un commentaire professionnel.
Langue: {lang}
Dataset: {ds['name']} ({ds['row_count']} lignes, {ds['column_count']} colonnes)
Score qualité: {ds['quality_score']}/100

STATISTIQUES CLÉS:
{chr(10).join(stats_summary) or 'Non disponibles'}

PROBLÈMES QUALITÉ:
{chr(10).join(quality_summary) or 'Aucun problème détecté'}

{instructions}
{few_shot}

Génère un commentaire analytique de 3-4 paragraphes : 1) description du dataset, 2) points saillants, 3) problèmes qualité à corriger, 4) recommandations pour l'analyse. Sois concis et professionnel."""

    try:
        async with httpx.AsyncClient(timeout=60) as client:
            response = await client.post(
                f"{OLLAMA_URL}/api/generate",
                json={"model": DEFAULT_MODEL, "prompt": prompt, "stream": False,
                      "options": {"temperature": 0.3, "num_predict": 600}}
            )
            if response.status_code == 200:
                return response.json().get("response", "Commentaire non disponible")
    except Exception as e:
        pass

    return f"Dataset '{ds['name']}' — {ds['row_count']} observations, score qualité {ds['quality_score']}/100. Analyse IA temporairement indisponible."
