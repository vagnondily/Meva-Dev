"""
Génération d'infographies HTML interactives avec Plotly.
Priorité absolue : HTML épuré, attrayant, responsive.
Pas de PowerPoint par défaut — seulement si demandé explicitement.
"""
import json
import pandas as pd
import plotly.graph_objects as go
import plotly.express as px
from plotly.subplots import make_subplots


# ─── Palette couleurs par défaut (overridable) ─────────────────
DEFAULT_PALETTE = {
    "primary":    "#1C5C7A",
    "secondary":  "#4D9DBF",
    "accent":     "#C8693C",
    "success":    "#2D8A4E",
    "warning":    "#E6A817",
    "bg":         "#F6F4EF",
    "text":       "#0E1F2B",
    "muted":      "#8A8275"
}

PLOTLY_LAYOUT = dict(
    paper_bgcolor="rgba(0,0,0,0)",
    plot_bgcolor="rgba(0,0,0,0)",
    font=dict(family="Inter, sans-serif", color="#0E1F2B"),
    margin=dict(l=20, r=20, t=40, b=20),
    legend=dict(bgcolor="rgba(0,0,0,0)"),
    colorway=["#1C5C7A", "#4D9DBF", "#C8693C", "#2D8A4E", "#E6A817", "#8A8275"]
)


def _palette(style: dict) -> dict:
    cp = style.get("color_palette") or {}
    if isinstance(cp, str):
        try:
            cp = json.loads(cp)
        except Exception:
            cp = {}
    return {**DEFAULT_PALETTE, **cp}


def generate_dataset_infographic_html(df: pd.DataFrame, profiles: list, ds: dict, style: dict) -> str:
    """
    Génère une page HTML complète avec :
    - KPI cards (lignes, colonnes, completude, doublons)
    - Distribution de chaque colonne numérique (histogramme)
    - Top valeurs pour les colonnes catégorielles (bar chart)
    - Heatmap de corrélation si > 2 colonnes numériques
    - Graphique de complétude des données
    """
    palette = _palette(style)
    dataset_name = ds.get("name", "Dataset")
    quality_score = ds.get("quality_score", 0)
    row_count = ds.get("row_count", len(df))
    col_count = ds.get("column_count", len(df.columns))

    numeric_profiles = [p for p in profiles if p["dtype"] == "numeric"]
    cat_profiles = [p for p in profiles if p["dtype"] in ("categorical", "boolean", "categorical_numeric")]

    charts_html = []

    # ─── 1. Graphique de complétude ────────────────────────────
    missing_data = [(p["name"], p["missing_pct"]) for p in profiles if p["missing_pct"] > 0]
    if missing_data:
        missing_data.sort(key=lambda x: x[1], reverse=True)
        cols_missing = [m[0] for m in missing_data[:15]]
        pcts_missing = [m[1] for m in missing_data[:15]]
        completeness = [100 - p for p in pcts_missing]

        fig_missing = go.Figure(go.Bar(
            x=completeness, y=cols_missing,
            orientation="h",
            marker=dict(color=[palette["success"] if c >= 90 else palette["warning"] if c >= 70 else palette["accent"] for c in completeness]),
            text=[f"{c:.0f}%" for c in completeness],
            textposition="outside"
        ))
        fig_missing.update_layout(
            title="Complétude des colonnes (%)",
            xaxis=dict(range=[0, 110]),
            **PLOTLY_LAYOUT
        )
        charts_html.append(("Qualité des données", _fig_to_div(fig_missing)))

    # ─── 2. Distributions numériques ───────────────────────────
    for p in numeric_profiles[:6]:
        col = p["name"]
        series = pd.to_numeric(df[col], errors="coerce").dropna()
        if len(series) < 2:
            continue

        fig = go.Figure()
        fig.add_trace(go.Histogram(
            x=series, nbinsx=30,
            marker_color=palette["primary"], opacity=0.8,
            name=col
        ))
        # Ligne médiane
        fig.add_vline(x=series.median(), line_dash="dash", line_color=palette["accent"],
                      annotation_text=f"Médiane: {series.median():.2f}")

        stats = p.get("stats", {})
        subtitle = f"Moy: {stats.get('mean', 0):.2f} | Std: {stats.get('std', 0):.2f} | Min: {stats.get('min', 0):.2f} | Max: {stats.get('max', 0):.2f}"
        fig.update_layout(title=f"Distribution — {col}<br><sub>{subtitle}</sub>", **PLOTLY_LAYOUT)
        charts_html.append((f"Distribution : {col}", _fig_to_div(fig)))

    # ─── 3. Top valeurs catégorielles ──────────────────────────
    for p in cat_profiles[:4]:
        col = p["name"]
        stats = p.get("stats", {})
        if isinstance(stats, str):
            try:
                stats = json.loads(stats)
            except Exception:
                stats = {}

        top_values = stats.get("top_values", [])
        if not top_values:
            vc = df[col].dropna().value_counts().head(10)
            top_values = [{"value": str(k), "count": int(v)} for k, v in vc.items()]

        if not top_values:
            continue

        top_values = top_values[:10]
        vals = [t["value"] for t in top_values]
        counts = [t["count"] for t in top_values]
        total = sum(counts)
        pcts = [round(c / total * 100, 1) if total > 0 else 0 for c in counts]

        fig = go.Figure(go.Bar(
            x=vals, y=counts,
            marker_color=palette["secondary"],
            text=[f"{p}%" for p in pcts],
            textposition="auto"
        ))
        fig.update_layout(title=f"Répartition — {col}", **PLOTLY_LAYOUT)
        charts_html.append((f"Répartition : {col}", _fig_to_div(fig)))

    # ─── 4. Heatmap de corrélation ─────────────────────────────
    if len(numeric_profiles) >= 3:
        num_cols = [p["name"] for p in numeric_profiles[:10]]
        corr_df = df[num_cols].apply(pd.to_numeric, errors="coerce").corr().round(2)

        fig_corr = go.Figure(go.Heatmap(
            z=corr_df.values,
            x=corr_df.columns.tolist(),
            y=corr_df.index.tolist(),
            colorscale=[[0, palette["accent"]], [0.5, "#FFFFFF"], [1, palette["primary"]]],
            zmin=-1, zmax=1,
            text=corr_df.values.round(2),
            texttemplate="%{text}",
            showscale=True
        ))
        fig_corr.update_layout(title="Matrice de corrélation", **PLOTLY_LAYOUT)
        charts_html.append(("Corrélations", _fig_to_div(fig_corr)))

    # ─── Assemblage HTML ───────────────────────────────────────
    quality_color = "#2D8A4E" if quality_score >= 80 else "#E6A817" if quality_score >= 60 else "#C8693C"

    charts_sections = ""
    for section_title, div in charts_html:
        charts_sections += f"""
        <section class="chart-section">
          <h3 class="chart-title">{section_title}</h3>
          <div class="chart-container">{div}</div>
        </section>
        """

    html = f"""<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Infographie — {dataset_name}</title>
  <script src="https://cdn.plot.ly/plotly-latest.min.js"></script>
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet"/>
  <style>
    *, *::before, *::after {{ box-sizing: border-box; margin: 0; padding: 0; }}
    body {{
      font-family: 'Inter', sans-serif;
      background: {palette['bg']};
      color: {palette['text']};
      line-height: 1.6;
    }}
    .header {{
      background: linear-gradient(135deg, {palette['primary']}, {palette['secondary']});
      color: white; padding: 2.5rem 3rem;
      display: flex; align-items: center; justify-content: space-between;
    }}
    .header h1 {{ font-family: 'Fraunces', serif; font-size: 2rem; font-weight: 600; }}
    .header .subtitle {{ font-size: 0.85rem; opacity: 0.8; margin-top: 0.25rem; }}
    .kpi-bar {{
      display: grid; grid-template-columns: repeat(4, 1fr); gap: 1rem;
      padding: 1.5rem 3rem; background: white; border-bottom: 1px solid #E8DCC8;
    }}
    .kpi-card {{
      text-align: center; padding: 1rem;
      border-radius: 10px; border: 1px solid #E8DCC8;
    }}
    .kpi-value {{ font-family: 'Fraunces', serif; font-size: 2rem; font-weight: 600; line-height: 1; }}
    .kpi-label {{ font-size: 0.75rem; color: #8A8275; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 0.25rem; }}
    .charts-wrapper {{ padding: 2rem 3rem; display: grid; gap: 1.5rem; grid-template-columns: 1fr; }}
    .chart-section {{
      background: white; border-radius: 14px; border: 1px solid #E8DCC8;
      overflow: hidden; padding: 1.5rem;
    }}
    .chart-title {{ font-size: 1rem; font-weight: 600; margin-bottom: 1rem; color: {palette['primary']}; }}
    .chart-container {{ width: 100%; }}
    .quality-badge {{
      display: inline-flex; align-items: center; gap: 0.5rem;
      background: rgba(255,255,255,0.2); border-radius: 999px;
      padding: 0.4rem 1rem; font-size: 0.85rem; font-weight: 600;
    }}
    .footer {{
      text-align: center; padding: 2rem; font-size: 0.75rem; color: #8A8275;
      border-top: 1px solid #E8DCC8;
    }}
    @media print {{
      .header {{ print-color-adjust: exact; -webkit-print-color-adjust: exact; }}
    }}
  </style>
</head>
<body>
  <header class="header">
    <div>
      <h1>{dataset_name}</h1>
      <div class="subtitle">Analyse exploratoire automatique — MEVA Intelligence Platform</div>
    </div>
    <div class="quality-badge" style="color:white;">
      <span>Score qualité</span>
      <strong style="font-size:1.2rem;color:{quality_color}">{quality_score}/100</strong>
    </div>
  </header>

  <div class="kpi-bar">
    <div class="kpi-card">
      <div class="kpi-value" style="color:{palette['primary']}">{row_count:,}</div>
      <div class="kpi-label">Observations</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-value" style="color:{palette['secondary']}">{col_count}</div>
      <div class="kpi-label">Variables</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-value" style="color:{palette['success'] if quality_score >= 80 else palette['accent']}">{quality_score}/100</div>
      <div class="kpi-label">Qualité</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-value" style="color:{palette['secondary']}">{len(numeric_profiles)}</div>
      <div class="kpi-label">Variables numériques</div>
    </div>
  </div>

  <div class="charts-wrapper">
    {charts_sections}
  </div>

  <footer class="footer">
    Généré par MEVA Intelligence Platform · Données analysées localement
  </footer>
</body>
</html>"""

    return html


def _fig_to_div(fig) -> str:
    """Convertit une figure Plotly en div HTML autonome."""
    return fig.to_html(full_html=False, include_plotlyjs=False, config={"responsive": True})
