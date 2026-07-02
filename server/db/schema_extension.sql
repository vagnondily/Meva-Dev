-- ============================================================
-- schema_extension.sql — à exécuter après schema.sql
--  1. Rôles utilisateurs affinés + permissions par superuser
--  2. Datasets multi-format (zip, .sav, .dta, .xlsx, .csv, .json...)
-- ============================================================

-- ---------- Rôles ----------
-- superuser  : gère les utilisateurs, tous les projets, la config globale
-- admin      : gère un/plusieurs projets, invite des analystes
-- analyst    : travaille sur ses projets assignés (chat, rapports, analyses)
-- observer   : lecture seule (dashboards, rapports publiés)
ALTER TABLE users
    DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users
    ADD CONSTRAINT users_role_check
    CHECK (role IN ('superuser', 'admin', 'analyst', 'observer'));

ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS invited_by UUID REFERENCES users(id);

-- Association utilisateur <-> projet (un analyste peut être limité à
-- certains projets ; superuser/admin voient tout ou selon assignation)
CREATE TABLE project_members (
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    project_role TEXT NOT NULL DEFAULT 'contributor', -- owner | contributor | viewer
    added_at TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (project_id, user_id)
);

-- Journal d'audit minimal des actions d'administration (ajout/désactivation
-- d'utilisateur, changement de rôle) — consultable par le superuser.
CREATE TABLE admin_audit_log (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    actor_id UUID REFERENCES users(id),
    action TEXT NOT NULL,          -- 'user.invited' | 'user.role_changed' | 'user.deactivated' ...
    target_user_id UUID REFERENCES users(id),
    details JSONB,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- DATASETS — fichiers de données bruts pour analyse avancée
-- (distinct de project_documents qui sert au RAG textuel)
-- ============================================================
CREATE TABLE datasets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    -- Fichier d'origine tel qu'uploadé (peut être un .zip contenant plusieurs fichiers)
    original_filename TEXT NOT NULL,
    original_file_type TEXT NOT NULL,  -- zip | sav | dta | xlsx | csv | json | tsv
    storage_path TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'uploaded', -- uploaded | extracting | profiling | ready | error
    error_message TEXT,
    uploaded_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Un dataset "uploaded" (zip) peut contenir plusieurs tables extraites.
-- Un dataset simple (csv unique) n'aura qu'une seule dataset_table.
CREATE TABLE dataset_tables (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    dataset_id UUID NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
    table_name TEXT NOT NULL,          -- ex: nom du fichier extrait du zip
    source_format TEXT NOT NULL,       -- sav | dta | xlsx | csv | json
    row_count INT,
    column_count INT,
    storage_path_parquet TEXT,         -- version normalisée (Parquet) pour requêtes rapides
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Profil de chaque variable (généré automatiquement à l'ingestion) :
-- essentiel pour que MEVA "comprenne" le dataset sans le relire entièrement
-- à chaque question.
CREATE TABLE dataset_variables (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    dataset_table_id UUID NOT NULL REFERENCES dataset_tables(id) ON DELETE CASCADE,
    variable_name TEXT NOT NULL,
    variable_label TEXT,               -- label SPSS/Stata si présent
    data_type TEXT NOT NULL,           -- numeric | categorical | text | date | boolean
    value_labels JSONB,                -- ex: {"1": "Oui", "2": "Non"} pour SPSS/Stata
    missing_count INT,
    missing_pct NUMERIC(5,2),
    summary_stats JSONB,               -- {mean, sd, min, max, n} ou {top_categories: [...]}
    created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_dataset_variables_table ON dataset_variables(dataset_table_id);

-- Résultats d'analyses lancées par MEVA sur un dataset (test statistique,
-- tableau croisé, régression...) — permet de les réafficher sans relancer
-- le calcul, et de les insérer dans le canvas de rapport.
CREATE TABLE dataset_analyses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    dataset_table_id UUID NOT NULL REFERENCES dataset_tables(id) ON DELETE CASCADE,
    conversation_id UUID REFERENCES conversations(id),
    analysis_type TEXT NOT NULL,       -- descriptive | crosstab | ttest | chi2 | anova | regression | custom
    parameters JSONB NOT NULL,         -- variables utilisées, options
    result JSONB NOT NULL,             -- résultat structuré (chiffres, table)
    narrative TEXT,                    -- interprétation en langage naturel générée par meva-qwen
    created_at TIMESTAMPTZ DEFAULT now()
);
