-- ============================================================
-- MEVA — Schéma de base de données (PostgreSQL + pgvector)
-- ============================================================
-- Principes :
--  1. Chaque PROJET a ses propres CONVERSATIONS, documents et
--     brouillons de rapport (isolation totale entre projets).
--  2. Une base de connaissances GLOBALE ("knowledge_documents")
--     permet de "former" MEVA une fois, et sert dans TOUS les
--     projets (méthodologie stat, guides SPSS, templates WFP...).
--  3. Le RAG applicatif (documents de projet) et le RAG de
--     formation (knowledge_documents) sont deux collections
--     vectorielles distinctes, combinées au moment du prompt.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ---------- Utilisateurs ----------
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'analyst', -- admin | analyst | observer
    created_at TIMESTAMPTZ DEFAULT now()
);

-- ---------- Projets ----------
-- Ex: "Regional Impact Assessment", "TPM Mid-Year Review", "PECMAM Process Monitoring"
CREATE TABLE projects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    activity TEXT,                 -- SMP | GD_PREVMA | MIARO | PECMAM | TPM | AUTRE
    description TEXT,
    status TEXT NOT NULL DEFAULT 'active', -- active | archived
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- ---------- Conversations (une par fil de discussion, rattachée à un projet) ----------
CREATE TABLE conversations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'Nouvelle discussion',
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_conversations_project ON conversations(project_id);

CREATE TABLE messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL,            -- user | assistant | system
    content TEXT NOT NULL,
    -- IDs des chunks (projet + connaissance) réellement utilisés pour générer
    -- cette réponse, pour traçabilité / audit des sources
    used_project_chunk_ids UUID[] DEFAULT '{}',
    used_knowledge_chunk_ids UUID[] DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_messages_conversation ON messages(conversation_id, created_at);

-- ============================================================
-- RAG DE PROJET — documents propres à un projet (données à analyser)
-- ============================================================
CREATE TABLE project_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    file_type TEXT NOT NULL,       -- pdf | docx | xlsx | csv
    uploaded_by UUID REFERENCES users(id),
    status TEXT NOT NULL DEFAULT 'processing', -- processing | ready | error
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE project_chunks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL REFERENCES project_documents(id) ON DELETE CASCADE,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    chunk_index INT NOT NULL,
    content TEXT NOT NULL,
    embedding VECTOR(768),         -- dimension de meva-embed (nomic-bert)
    created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_project_chunks_embedding ON project_chunks
    USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
CREATE INDEX idx_project_chunks_project ON project_chunks(project_id);

-- ============================================================
-- BASE DE CONNAISSANCES GLOBALE — "former" MEVA (méthodologie,
-- guides statistiques, manuels SPSS, procédures WFP, templates...)
-- Disponible dans TOUS les projets, indépendamment du project_id.
-- ============================================================
CREATE TABLE knowledge_categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    slug TEXT UNIQUE NOT NULL,     -- ex: 'stats-methodology', 'spss', 'report-templates', 'wfp-standards'
    label TEXT NOT NULL,
    description TEXT
);

INSERT INTO knowledge_categories (slug, label, description) VALUES
    ('stats-methodology', 'Méthodologie statistique', 'Guides d''analyse statistique générale (tests, échantillonnage, interprétation)'),
    ('spss', 'SPSS', 'Syntaxes, procédures et bonnes pratiques SPSS'),
    ('report-templates', 'Templates de rapport', 'Structures et gabarits de rapports WFP (TPM, process monitoring, EFSA...)'),
    ('wfp-standards', 'Standards WFP', 'Normes M&E, glossaire, indicateurs standards WFP');

CREATE TABLE knowledge_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    category_id UUID NOT NULL REFERENCES knowledge_categories(id),
    title TEXT NOT NULL,
    filename TEXT NOT NULL,
    file_type TEXT NOT NULL,
    -- Résumé auto-généré au moment de l'ingestion, affiché dans l'UI
    -- "Formation MEVA" pour vérifier ce que le modèle a compris du doc
    ingestion_summary TEXT,
    uploaded_by UUID REFERENCES users(id),
    status TEXT NOT NULL DEFAULT 'processing', -- processing | ready | error
    -- Permet de désactiver un doc sans le supprimer (ex: version obsolète)
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_knowledge_documents_category ON knowledge_documents(category_id);

CREATE TABLE knowledge_chunks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
    category_id UUID NOT NULL REFERENCES knowledge_categories(id),
    chunk_index INT NOT NULL,
    content TEXT NOT NULL,
    embedding VECTOR(768),
    created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_knowledge_chunks_embedding ON knowledge_chunks
    USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
CREATE INDEX idx_knowledge_chunks_category ON knowledge_chunks(category_id);

-- Journal d'application : quand MEVA utilise une connaissance apprise
-- pendant une vraie analyse, on trace laquelle -> permet de savoir
-- si un guide uploadé est effectivement utile ou jamais mobilisé.
CREATE TABLE knowledge_usage_log (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    knowledge_chunk_id UUID NOT NULL REFERENCES knowledge_chunks(id),
    conversation_id UUID REFERENCES conversations(id),
    project_id UUID REFERENCES projects(id),
    used_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- RAPPORTS (canvas de rédaction conversationnelle)
-- ============================================================
CREATE TABLE report_drafts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    conversation_id UUID REFERENCES conversations(id),
    title TEXT NOT NULL,
    -- Structure JSON : [{id, title, content, order}, ...]
    sections JSONB NOT NULL DEFAULT '[]',
    version INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE report_versions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    report_draft_id UUID NOT NULL REFERENCES report_drafts(id) ON DELETE CASCADE,
    version INT NOT NULL,
    sections JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- INFOGRAPHIES générées (HTML interactif ou image statique)
-- ============================================================
CREATE TABLE generated_visuals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    conversation_id UUID REFERENCES conversations(id),
    kind TEXT NOT NULL,            -- 'html' | 'png' | 'svg'
    title TEXT,
    -- Pour 'html' : le code source complet. Pour 'png'/'svg' : chemin de stockage.
    content TEXT,
    storage_path TEXT,
    source_chart_spec JSONB,       -- spec Vega-Lite/Matplotlib utilisée pour régénérer
    created_at TIMESTAMPTZ DEFAULT now()
);
