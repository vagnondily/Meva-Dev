// server/routes/chat.js
//
// Orchestration du chat MEVA :
//  1. Reçoit un message dans une conversation (rattachée à un project_id)
//  2. Embedde la question avec meva-embed
//  3. Recherche vectorielle en parallèle sur :
//       - project_chunks  (filtré par project_id)  -> les données du projet
//       - knowledge_chunks (filtré par catégorie déduite) -> la méthode à appliquer
//  4. Construit le prompt système avec les deux contextes
//  5. Streame la réponse de meva-qwen (Ollama) au client
//  6. Persiste le message + les IDs de chunks utilisés (traçabilité)

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://172.17.0.1:11434";
const CHAT_MODEL = "meva-qwen:latest";
const EMBED_MODEL = "meva-embed:latest";

const TOP_K_PROJECT = 6;
const TOP_K_KNOWLEDGE = 4;

async function embedText(text, cache) {
  if (cache) {
    const cached = await cache.getCachedEmbedding(text);
    if (cached) return cached;
  }

  const res = await fetch(`${OLLAMA_BASE_URL}/api/embeddings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: EMBED_MODEL, prompt: text }),
  });
  if (!res.ok) throw new Error(`Embedding failed: ${res.status}`);
  const data = await res.json();

  if (cache) await cache.setCachedEmbedding(text, data.embedding);
  return data.embedding; // number[768]
}

// Déduction simple de catégorie de connaissance à partir du texte de la
// question. À terme, remplacer par une classification plus fine (ou laisser
// meva-qwen choisir la catégorie via un premier appel léger).
function guessKnowledgeCategory(text) {
  const t = text.toLowerCase();
  if (t.includes("spss")) return "spss";
  if (/(test|significativit|chi2|anova|corrélation|échantillon)/.test(t)) return "stats-methodology";
  if (/(template|structure du rapport|plan du rapport|gabarit)/.test(t)) return "report-templates";
  if (/(indicateur standard|norme|glossaire|définition wfp)/.test(t)) return "wfp-standards";
  return null; // pas de filtre -> recherche toutes catégories
}

async function retrieveProjectChunks(pool, projectId, embedding) {
  const { rows } = await pool.query(
    `SELECT id, content, 1 - (embedding <=> $1) AS score
     FROM project_chunks
     WHERE project_id = $2
     ORDER BY embedding <=> $1
     LIMIT $3`,
    [JSON.stringify(embedding), projectId, TOP_K_PROJECT]
  );
  return rows;
}

async function retrieveKnowledgeChunks(pool, embedding, categorySlug) {
  const params = [JSON.stringify(embedding)];
  let categoryFilter = "";
  if (categorySlug) {
    params.push(categorySlug);
    categoryFilter = `AND kc.category_id = (SELECT id FROM knowledge_categories WHERE slug = $2)`;
  }
  params.push(TOP_K_KNOWLEDGE);
  const { rows } = await pool.query(
    `SELECT kc.id, kc.content, kd.title, 1 - (kc.embedding <=> $1) AS score
     FROM knowledge_chunks kc
     JOIN knowledge_documents kd ON kd.id = kc.document_id
     WHERE kd.is_active = true ${categoryFilter}
     ORDER BY kc.embedding <=> $1
     LIMIT $${params.length}`,
    params
  );
  return rows;
}

function buildSystemPrompt({ projectChunks, knowledgeChunks, documentDraft }) {
  const projectContext = projectChunks.length
    ? projectChunks.map((c, i) => `[Donnée projet ${i + 1}] ${c.content}`).join("\n\n")
    : "(aucune donnée de projet pertinente trouvée)";

  const knowledgeContext = knowledgeChunks.length
    ? knowledgeChunks
        .map((c, i) => `[Méthode ${i + 1} — ${c.title}] ${c.content}`)
        .join("\n\n")
    : "(aucune méthodologie spécifique mobilisée pour cette question)";

  const draftContext = documentDraft?.sections?.length
    ? documentDraft.sections
        .map((s) => `### ${s.title}\n${s.content}`)
        .join("\n\n")
    : "(le rapport est vide pour l'instant)";

  return `Tu es MEVA, l'assistant analyste virtuel de suivi-évaluation du PAM/WFP Madagascar.

Applique la méthodologie ci-dessous aux données ci-dessous quand c'est pertinent.
Sois précis, cite les chiffres exacts des données projet, ne rédige jamais une
méthode que le guide fourni contredit.

--- MÉTHODOLOGIE DISPONIBLE ---
${knowledgeContext}

--- DONNÉES DU PROJET ---
${projectContext}

--- RAPPORT EN COURS DE RÉDACTION ---
${draftContext}

Quand tu proposes un paragraphe à insérer dans le rapport, encadre-le
strictement entre les balises <draft> et </draft>, sans rien d'autre à
l'intérieur des balises.`;
}

async function* streamOllamaChat({ systemPrompt, history, userMessage }) {
  const res = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: CHAT_MODEL,
      stream: true,
      messages: [
        { role: "system", content: systemPrompt },
        ...history.map((m) => ({ role: m.role, content: m.content })),
        { role: "user", content: userMessage },
      ],
    }),
  });
  if (!res.ok || !res.body) throw new Error(`Ollama chat failed: ${res.status}`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      const json = JSON.parse(line);
      if (json.message?.content) yield json.message.content;
      if (json.done) return;
    }
  }
}

function extractDraft(fullText) {
  const match = fullText.match(/<draft>([\s\S]*?)<\/draft>/);
  return match ? match[1].trim() : null;
}

module.exports = async function chatRoutes(fastify) {
  const pool = fastify.pg;
  const cache = fastify.cache; // décoré dans server.js (client Redis)

  fastify.post("/api/conversations/:conversationId/messages", async (req, reply) => {
    const { conversationId } = req.params;
    const { message } = req.body;

    const convRes = await pool.query(
      `SELECT c.id, c.project_id FROM conversations c WHERE c.id = $1`,
      [conversationId]
    );
    if (!convRes.rows.length) return reply.code(404).send({ error: "Conversation introuvable" });
    const { project_id: projectId } = convRes.rows[0];

    const historyRes = await pool.query(
      `SELECT role, content FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC LIMIT 20`,
      [conversationId]
    );

    const draftRes = await pool.query(
      `SELECT sections FROM report_drafts WHERE conversation_id = $1 ORDER BY updated_at DESC LIMIT 1`,
      [conversationId]
    );
    const documentDraft = { sections: draftRes.rows[0]?.sections || [] };

    // 1. Embedding de la question (mis en cache)
    const embedding = await embedText(message, cache);

    // 2. Retrieval combiné (parallèle), avec cache court par projet+question
    const categorySlug = guessKnowledgeCategory(message);
    let projectChunks, knowledgeChunks;
    const cachedRetrieval = await cache?.getCachedRetrieval(projectId, message);
    if (cachedRetrieval) {
      ({ projectChunks, knowledgeChunks } = cachedRetrieval);
    } else {
      [projectChunks, knowledgeChunks] = await Promise.all([
        retrieveProjectChunks(pool, projectId, embedding),
        retrieveKnowledgeChunks(pool, embedding, categorySlug),
      ]);
      await cache?.setCachedRetrieval(projectId, message, { projectChunks, knowledgeChunks });
    }

    // 3. Prompt système combiné
    const systemPrompt = buildSystemPrompt({ projectChunks, knowledgeChunks, documentDraft });

    // 4. Sauvegarde du message utilisateur
    await pool.query(
      `INSERT INTO messages (conversation_id, role, content) VALUES ($1, 'user', $2)`,
      [conversationId, message]
    );

    // 5. Streaming de la réponse au client (Server-Sent Events)
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });

    let fullText = "";
    try {
      for await (const token of streamOllamaChat({
        systemPrompt,
        history: historyRes.rows,
        userMessage: message,
      })) {
        fullText += token;
        reply.raw.write(`data: ${JSON.stringify({ token })}\n\n`);
      }
    } catch (err) {
      reply.raw.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
      reply.raw.end();
      return;
    }

    // 6. Persistance de la réponse + traçabilité des chunks utilisés
    const draft = extractDraft(fullText);
    await pool.query(
      `INSERT INTO messages (conversation_id, role, content, used_project_chunk_ids, used_knowledge_chunk_ids)
       VALUES ($1, 'assistant', $2, $3, $4)`,
      [
        conversationId,
        fullText,
        projectChunks.map((c) => c.id),
        knowledgeChunks.map((c) => c.id),
      ]
    );

    // Journal d'usage de la base de connaissances (pour le compteur "utilisé Nx")
    for (const chunk of knowledgeChunks) {
      await pool.query(
        `INSERT INTO knowledge_usage_log (knowledge_chunk_id, conversation_id, project_id) VALUES ($1, $2, $3)`,
        [chunk.id, conversationId, projectId]
      );
    }

    reply.raw.write(`data: ${JSON.stringify({ done: true, draft })}\n\n`);
    reply.raw.end();
  });

  // Création d'une nouvelle conversation, toujours rattachée à un projet
  fastify.post("/api/projects/:projectId/conversations", async (req, reply) => {
    const { projectId } = req.params;
    const { title } = req.body;
    const { rows } = await pool.query(
      `INSERT INTO conversations (project_id, title) VALUES ($1, $2) RETURNING *`,
      [projectId, title || "Nouvelle discussion"]
    );
    return rows[0];
  });

  fastify.get("/api/projects/:projectId/conversations", async (req) => {
    const { projectId } = req.params;
    const { rows } = await pool.query(
      `SELECT * FROM conversations WHERE project_id = $1 ORDER BY updated_at DESC`,
      [projectId]
    );
    return rows;
  });

  // Historique des messages d'une conversation (chargement du panneau chat)
  fastify.get("/api/conversations/:conversationId/messages", async (req) => {
    const { conversationId } = req.params;
    const { rows } = await pool.query(
      `SELECT id, role, content, created_at FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC`,
      [conversationId]
    );
    return rows;
  });

  // Lecture du brouillon de rapport en cours pour une conversation
  fastify.get("/api/conversations/:conversationId/report-draft", async (req) => {
    const { conversationId } = req.params;
    const { rows } = await pool.query(
      `SELECT * FROM report_drafts WHERE conversation_id = $1 ORDER BY updated_at DESC LIMIT 1`,
      [conversationId]
    );
    return rows[0] || null;
  });

  // Sauvegarde (upsert) du brouillon — appelé par l'auto-save du canvas.
  // Une nouvelle ligne dans report_versions est conservée à chaque
  // sauvegarde pour permettre un historique/rollback.
  fastify.put("/api/conversations/:conversationId/report-draft", async (req) => {
    const { conversationId } = req.params;
    const { projectId, title, sections } = req.body;

    const { rows: existing } = await pool.query(
      `SELECT id, version FROM report_drafts WHERE conversation_id = $1`,
      [conversationId]
    );

    let draft;
    if (existing.length) {
      const nextVersion = existing[0].version + 1;
      const { rows } = await pool.query(
        `UPDATE report_drafts SET sections = $1, title = $2, version = $3, updated_at = now()
         WHERE id = $4 RETURNING *`,
        [JSON.stringify(sections), title, nextVersion, existing[0].id]
      );
      draft = rows[0];
    } else {
      const { rows } = await pool.query(
        `INSERT INTO report_drafts (project_id, conversation_id, title, sections)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [projectId, conversationId, title, JSON.stringify(sections)]
      );
      draft = rows[0];
    }

    await pool.query(
      `INSERT INTO report_versions (report_draft_id, version, sections) VALUES ($1, $2, $3)`,
      [draft.id, draft.version, JSON.stringify(sections)]
    );

    return draft;
  });
};
