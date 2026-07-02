// server/routes/knowledge.route.js
//
// "Formation MEVA" côté backend : upload d'un document méthodologique
// (PDF/Word/texte/syntaxe SPSS), extraction du texte, découpage en
// chunks, embedding via meva-embed, résumé d'ingestion via meva-qwen,
// stockage dans knowledge_documents / knowledge_chunks.
//
// L'extraction de texte pour PDF/DOCX est déléguée au microservice
// Python (data_ingest_service.py expose /extract-text pour ces formats,
// voir note en bas de fichier) — CSV/JSON/texte brut sont lus directement.

const { requireMinRole } = require("../middleware/auth");

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://172.17.0.1:11434";
const DATA_INGEST_URL = process.env.DATA_INGEST_URL || "http://data-ingest:8000";
const EMBED_MODEL = "meva-embed:latest";
const CHAT_MODEL = "meva-qwen:latest";

const CHUNK_SIZE = 1200; // caractères, approx. 250-300 tokens
const CHUNK_OVERLAP = 150;

function chunkText(text) {
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + CHUNK_SIZE, text.length);
    chunks.push(text.slice(start, end));
    start += CHUNK_SIZE - CHUNK_OVERLAP;
  }
  return chunks.filter((c) => c.trim().length > 20);
}

async function embed(text) {
  const res = await fetch(`${OLLAMA_BASE_URL}/api/embeddings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: EMBED_MODEL, prompt: text }),
  });
  if (!res.ok) throw new Error(`Embedding échoué: ${res.status}`);
  return (await res.json()).embedding;
}

async function summarizeIngestion(title, firstChunks) {
  const res = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: CHAT_MODEL,
      stream: false,
      messages: [
        {
          role: "system",
          content:
            "Résume en 2-3 phrases ce que ce document apporte comme méthode ou procédure, pour un analyste M&E. Sois concret, pas générique.",
        },
        { role: "user", content: `Titre: ${title}\n\nExtrait:\n${firstChunks.join("\n\n").slice(0, 4000)}` },
      ],
    }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.message?.content?.trim() || null;
}

// Extraction de texte selon le type de fichier reçu.
async function extractText(filename, buffer) {
  const ext = filename.split(".").pop().toLowerCase();

  if (["txt", "sps", "md", "csv"].includes(ext)) {
    return buffer.toString("utf-8");
  }

  // PDF / DOCX : délégué au microservice Python qui a les libs adaptées
  // (pypdf / python-docx) — endpoint à ajouter dans data_ingest_service.py :
  //   POST /extract-text  (multipart file) -> { text: "..." }
  const form = new FormData();
  form.append("file", new Blob([buffer]), filename);
  const res = await fetch(`${DATA_INGEST_URL}/extract-text`, { method: "POST", body: form });
  if (!res.ok) throw new Error(`Extraction de texte échouée pour ${filename}`);
  const data = await res.json();
  return data.text;
}

module.exports = async function knowledgeRoutes(fastify) {
  const pool = fastify.pg;

  fastify.get("/api/knowledge/categories", async () => {
    const { rows } = await pool.query(`SELECT * FROM knowledge_categories ORDER BY label`);
    return rows;
  });

  fastify.get("/api/knowledge/documents", async (req) => {
    const { category } = req.query;
    const params = [];
    let where = "WHERE kd.is_active = true";
    if (category) {
      params.push(category);
      where += ` AND kc2.slug = $${params.length}`;
    }
    const { rows } = await pool.query(
      `SELECT kd.*, kc2.slug AS category_slug, kc2.label AS category_label,
              (SELECT count(*) FROM knowledge_usage_log ul
                 JOIN knowledge_chunks c ON c.id = ul.knowledge_chunk_id
                WHERE c.document_id = kd.id) AS usage_count
       FROM knowledge_documents kd
       JOIN knowledge_categories kc2 ON kc2.id = kd.category_id
       ${where}
       ORDER BY kd.created_at DESC`,
      params
    );
    return rows;
  });

  fastify.post(
    "/api/knowledge/documents",
    { preHandler: [requireMinRole("admin")] }, // former MEVA est réservé aux admins/superuser
    async (req, reply) => {
      const data = await req.file();
      if (!data) return reply.code(400).send({ error: "Aucun fichier reçu" });

      const categorySlug = data.fields?.category?.value || "stats-methodology";
      const buffer = await data.toBuffer();

      const { rows: catRows } = await pool.query(
        `SELECT id FROM knowledge_categories WHERE slug = $1`,
        [categorySlug]
      );
      if (!catRows.length) return reply.code(400).send({ error: "Catégorie inconnue" });
      const categoryId = catRows[0].id;

      const { rows: docRows } = await pool.query(
        `INSERT INTO knowledge_documents (category_id, title, filename, file_type, uploaded_by, status)
         VALUES ($1, $2, $3, $4, $5, 'processing') RETURNING id`,
        [
          categoryId,
          data.filename.replace(/\.[^.]+$/, ""),
          data.filename,
          data.filename.split(".").pop().toLowerCase(),
          req.user.id,
        ]
      );
      const documentId = docRows[0].id;

      try {
        const text = await extractText(data.filename, buffer);
        const chunks = chunkText(text);
        if (!chunks.length) throw new Error("Aucun contenu exploitable extrait du document");

        for (let i = 0; i < chunks.length; i++) {
          const embedding = await embed(chunks[i]);
          await pool.query(
            `INSERT INTO knowledge_chunks (document_id, category_id, chunk_index, content, embedding)
             VALUES ($1, $2, $3, $4, $5)`,
            [documentId, categoryId, i, chunks[i], JSON.stringify(embedding)]
          );
        }

        const summary = await summarizeIngestion(data.filename, chunks.slice(0, 3));

        await pool.query(
          `UPDATE knowledge_documents SET status = 'ready', ingestion_summary = $2 WHERE id = $1`,
          [documentId, summary]
        );

        return { documentId, chunkCount: chunks.length, summary };
      } catch (err) {
        await pool.query(`UPDATE knowledge_documents SET status = 'error' WHERE id = $1`, [documentId]);
        return reply.code(502).send({ error: "Échec de la formation MEVA", detail: err.message });
      }
    }
  );

  fastify.delete(
    "/api/knowledge/documents/:id",
    { preHandler: [requireMinRole("admin")] },
    async (req) => {
      await pool.query(`DELETE FROM knowledge_documents WHERE id = $1`, [req.params.id]);
      return { deleted: true };
    }
  );
};
