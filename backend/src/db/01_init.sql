-- ═══════════════════════════════════════════════
--   MEVA IA — Initialisation Base de Données
-- ═══════════════════════════════════════════════

-- Extension vectorielle
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ─────────────────────────────────────────
-- UTILISATEURS
-- ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email       VARCHAR(255) UNIQUE NOT NULL,
  password    VARCHAR(255) NOT NULL,
  name        VARCHAR(255) NOT NULL,
  role        VARCHAR(50) DEFAULT 'analyst' CHECK (role IN ('admin', 'analyst', 'viewer')),
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- PROJETS M&E
-- ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS projects (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name         VARCHAR(255) NOT NULL,
  description  TEXT,
  program      VARCHAR(100),
  region       VARCHAR(100),
  status       VARCHAR(50) DEFAULT 'active' CHECK (status IN ('active', 'closed', 'draft')),
  owner_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- DOCUMENTS / RAPPORTS
-- ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS documents (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id   UUID REFERENCES projects(id) ON DELETE CASCADE,
  name         VARCHAR(500) NOT NULL,
  file_path    VARCHAR(1000) NOT NULL,
  file_type    VARCHAR(50),
  file_size    BIGINT,
  status       VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'indexed', 'error')),
  uploaded_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- CHUNKS VECTORIELS (RAG)
-- ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS document_chunks (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  document_id  UUID REFERENCES documents(id) ON DELETE CASCADE,
  chunk_index  INTEGER NOT NULL,
  content      TEXT NOT NULL,
  embedding    vector(768),
  metadata     JSONB DEFAULT '{}',
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

-- Index HNSW pour recherche vectorielle rapide
CREATE INDEX IF NOT EXISTS idx_chunks_embedding
  ON document_chunks USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- ─────────────────────────────────────────
-- CONVERSATIONS / CHAT
-- ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS conversations (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id   UUID REFERENCES projects(id) ON DELETE CASCADE,
  user_id      UUID REFERENCES users(id) ON DELETE CASCADE,
  title        VARCHAR(500) DEFAULT 'Nouvelle conversation',
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  conversation_id  UUID REFERENCES conversations(id) ON DELETE CASCADE,
  role             VARCHAR(20) CHECK (role IN ('user', 'assistant', 'system')),
  content          TEXT NOT NULL,
  tokens_used      INTEGER DEFAULT 0,
  sources          JSONB DEFAULT '[]',
  created_at       TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- INDICATEURS M&E
-- ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS indicators (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id   UUID REFERENCES projects(id) ON DELETE CASCADE,
  name         VARCHAR(500) NOT NULL,
  description  TEXT,
  category     VARCHAR(100),
  unit         VARCHAR(100),
  baseline     DECIMAL,
  target       DECIMAL,
  alert_threshold_low   DECIMAL,
  alert_threshold_high  DECIMAL,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS indicator_values (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  indicator_id  UUID REFERENCES indicators(id) ON DELETE CASCADE,
  value         DECIMAL NOT NULL,
  period        VARCHAR(50),
  collected_at  TIMESTAMPTZ DEFAULT NOW(),
  notes         TEXT
);

-- ─────────────────────────────────────────
-- ALERTES
-- ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS alerts (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  indicator_id  UUID REFERENCES indicators(id) ON DELETE CASCADE,
  project_id    UUID REFERENCES projects(id) ON DELETE CASCADE,
  severity      VARCHAR(20) DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'critical')),
  message       TEXT NOT NULL,
  value         DECIMAL,
  threshold     DECIMAL,
  acknowledged  BOOLEAN DEFAULT FALSE,
  acknowledged_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alerts_unacknowledged
  ON alerts (project_id, acknowledged) WHERE acknowledged = FALSE;

-- Note : l'utilisateur admin par défaut est créé automatiquement
-- au démarrage du backend (voir src/db/seed.js), afin de garantir
-- un hash bcrypt valide généré dynamiquement plutôt que codé en dur.

-- Projet exemple WFP Madagascar
INSERT INTO projects (name, description, program, region, status)
VALUES (
  'Suivi GD/PREVMA 2026',
  'Monitoring distribution générale et programme PREVMA — Sud Madagascar',
  'GD/PREVMA',
  'Androy / Anosy',
  'active'
) ON CONFLICT DO NOTHING;

-- ─────────────────────────────────────────
-- EXTENSION UTILISATEURS (RBAC complet)
-- ─────────────────────────────────────────
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active   BOOLEAN DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login  TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url  VARCHAR(500);
ALTER TABLE users ADD COLUMN IF NOT EXISTS preferences JSONB DEFAULT '{}';
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_attempts INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until    TIMESTAMPTZ;

-- Permissions personnalisées par utilisateur (surcharge le rôle)
CREATE TABLE IF NOT EXISTS user_permissions (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID REFERENCES users(id) ON DELETE CASCADE,
  resource    VARCHAR(100) NOT NULL,  -- projects, documents, datasets, analytics, admin...
  action      VARCHAR(50) NOT NULL,   -- read, write, delete, export, manage
  granted     BOOLEAN DEFAULT TRUE,
  granted_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, resource, action)
);

-- ─────────────────────────────────────────
-- AUDIT TRAIL
-- ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS audit_logs (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  user_email  VARCHAR(255),
  action      VARCHAR(100) NOT NULL,   -- login, logout, create_project, delete_user...
  resource    VARCHAR(100),            -- projects, users, datasets...
  resource_id VARCHAR(255),
  details     JSONB DEFAULT '{}',      -- avant/après pour les modifs
  ip_address  VARCHAR(50),
  user_agent  VARCHAR(500),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user    ON audit_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

-- ─────────────────────────────────────────
-- PARAMÈTRES SYSTÈME
-- ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS system_settings (
  key         VARCHAR(200) PRIMARY KEY,
  value       JSONB NOT NULL,
  description TEXT,
  updated_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO system_settings (key, value, description) VALUES
  ('app.name',           '"MEVA Intelligence Platform"', 'Nom de l''application'),
  ('app.language',       '"fr"',                         'Langue par défaut (fr/en)'),
  ('app.theme',          '"light"',                      'Thème par défaut (light/dark)'),
  ('ai.default_model',   '"qwen2.5:7b"',                 'Modèle LLM par défaut'),
  ('ai.embed_model',     '"nomic-embed-text"',           'Modèle d''embeddings'),
  ('ai.temperature',     '0.3',                          'Température de génération'),
  ('ai.context_window',  '4096',                         'Taille du contexte LLM'),
  ('security.max_failed_attempts', '5',                  'Tentatives max avant verrouillage'),
  ('security.lockout_minutes',     '30',                 'Durée du verrouillage (minutes)'),
  ('security.session_hours',       '24',                 'Durée de session (heures)'),
  ('reports.default_logo',         'null',               'Logo organisation (base64)'),
  ('reports.primary_color',        '"#1C5C7A"',          'Couleur principale des rapports'),
  ('reports.preferred_format',     '"html"',             'Format de rapport préféré')
ON CONFLICT (key) DO NOTHING;

-- ─────────────────────────────────────────
-- TRAINING / FINE-TUNING DES RÉPONSES IA
-- (Project Brain — corrections validées)
-- ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ai_training_examples (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id    UUID REFERENCES projects(id) ON DELETE CASCADE,
  context_type  VARCHAR(50) DEFAULT 'chat',   -- chat, report, infographic, analysis
  user_input    TEXT NOT NULL,
  bad_response  TEXT,           -- réponse initiale jugée incorrecte
  good_response TEXT NOT NULL,  -- correction validée par l'utilisateur
  tags          JSONB DEFAULT '[]',
  validated_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

-- Styles de rapport définis par projet
CREATE TABLE IF NOT EXISTS project_report_styles (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id     UUID REFERENCES projects(id) ON DELETE CASCADE UNIQUE,
  report_type    VARCHAR(100),   -- donor_report, situation_report, evaluation...
  language       VARCHAR(10) DEFAULT 'fr',
  tone           VARCHAR(50) DEFAULT 'professional',
  sections       JSONB DEFAULT '[]',  -- ordre et contenu des sections
  color_palette  JSONB DEFAULT '{}',
  logo_base64    TEXT,
  instructions   TEXT,           -- consignes libres pour l'IA
  updated_at     TIMESTAMPTZ DEFAULT NOW()
);
