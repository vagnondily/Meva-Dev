-- ═══════════════════════════════════════════════
--   MEVA Data Engine — Schéma additionnel
--   Exécuté après init.sql (tables existantes)
-- ═══════════════════════════════════════════════

-- ─────────────────────────────────────────
-- DATASETS IMPORTÉS
-- ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS datasets (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id      UUID REFERENCES projects(id) ON DELETE CASCADE,
  name            VARCHAR(500) NOT NULL,
  source_filename VARCHAR(500),
  source_format   VARCHAR(50),         -- csv, xlsx, sav, dta, parquet, geojson...
  storage_path    VARCHAR(1000),       -- chemin du fichier Parquet normalisé
  row_count       INTEGER,
  column_count    INTEGER,
  status          VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'ready', 'error')),
  quality_score   DECIMAL,
  uploaded_by     UUID REFERENCES users(id) ON DELETE SET NULL,
  metadata        JSONB DEFAULT '{}',   -- encodage détecté, séparateur, info ODK/Kobo...
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- COLONNES DE CHAQUE DATASET (profiling)
-- ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS dataset_columns (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  dataset_id      UUID REFERENCES datasets(id) ON DELETE CASCADE,
  name            VARCHAR(500) NOT NULL,
  position        INTEGER,
  dtype           VARCHAR(50),          -- numeric, categorical, datetime, text, boolean, geo
  missing_count   INTEGER DEFAULT 0,
  missing_pct     DECIMAL,
  unique_count    INTEGER,
  stats           JSONB DEFAULT '{}',   -- min/max/mean/std pour numérique, top valeurs pour catégoriel
  is_likely_id    BOOLEAN DEFAULT FALSE,
  is_likely_geo   BOOLEAN DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_dataset_columns_dataset ON dataset_columns(dataset_id);

-- ─────────────────────────────────────────
-- PROBLÈMES DE QUALITÉ DÉTECTÉS
-- ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS dataset_quality_issues (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  dataset_id      UUID REFERENCES datasets(id) ON DELETE CASCADE,
  issue_type      VARCHAR(50),          -- duplicate, missing, outlier, inconsistency, encoding
  severity        VARCHAR(20) DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'critical')),
  column_name     VARCHAR(500),
  description     TEXT,
  affected_rows   INTEGER,
  sample_row_ids  JSONB DEFAULT '[]',
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_quality_issues_dataset ON dataset_quality_issues(dataset_id);

-- ─────────────────────────────────────────
-- ANALYSES STATISTIQUES SAUVEGARDÉES
-- ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS analyses (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  dataset_id      UUID REFERENCES datasets(id) ON DELETE CASCADE,
  project_id      UUID REFERENCES projects(id) ON DELETE CASCADE,
  analysis_type   VARCHAR(50),          -- descriptive, crosstab, correlation, regression, timeseries, cluster
  config          JSONB DEFAULT '{}',   -- paramètres utilisés (colonnes, options)
  result          JSONB DEFAULT '{}',   -- résultat structuré
  created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_analyses_dataset ON analyses(dataset_id);

-- ─────────────────────────────────────────
-- COUCHES GIS (GeoJSON importés)
-- ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gis_layers (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id      UUID REFERENCES projects(id) ON DELETE CASCADE,
  dataset_id      UUID REFERENCES datasets(id) ON DELETE SET NULL,
  name            VARCHAR(500) NOT NULL,
  geometry_type   VARCHAR(50),          -- Point, Polygon, LineString...
  feature_count   INTEGER,
  storage_path    VARCHAR(1000),        -- GeoJSON normalisé stocké sur disque
  bounds          JSONB,                -- bounding box [minLon, minLat, maxLon, maxLat]
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- PROJECT BRAIN — connaissances validées réutilisables
-- ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS project_knowledge (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id      UUID REFERENCES projects(id) ON DELETE CASCADE,
  knowledge_type  VARCHAR(50),          -- indicator_definition, methodology, correction, business_rule, theory_of_change
  title           VARCHAR(500) NOT NULL,
  content         TEXT NOT NULL,
  validated_by    UUID REFERENCES users(id) ON DELETE SET NULL,
  is_active       BOOLEAN DEFAULT TRUE,
  embedding       vector(768),
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_project_knowledge_embedding
  ON project_knowledge USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS idx_project_knowledge_project ON project_knowledge(project_id, is_active);
