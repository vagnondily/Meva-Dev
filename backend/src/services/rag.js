import { query } from '../db/client.js'
import { generateEmbedding } from './ollama.js'
import { getCachedEmbedding, setCachedEmbedding, getCachedSearch, setCachedSearch } from './cache.js'

// ─── Recherche par similarité vectorielle (avec cache) ──────
export async function searchSimilarChunks(queryText, projectId = null, limit = 5) {
  // 1. Vérifie le cache de résultats complets (requête identique récente)
  const cachedResults = await getCachedSearch(queryText, projectId)
  if (cachedResults) return cachedResults

  // 2. Vérifie le cache d'embedding (évite un appel Ollama coûteux en CPU)
  let embedding = await getCachedEmbedding(queryText)
  if (!embedding) {
    embedding = await generateEmbedding(queryText)
    await setCachedEmbedding(queryText, embedding)
  }

  const vectorStr = `[${embedding.join(',')}]`

  const sql = projectId
    ? `
        SELECT dc.content, dc.metadata, d.name as doc_name,
               1 - (dc.embedding <=> $1::vector) AS similarity
        FROM document_chunks dc
        JOIN documents d ON d.id = dc.document_id
        WHERE d.project_id = $2
          AND dc.embedding IS NOT NULL
        ORDER BY dc.embedding <=> $1::vector
        LIMIT $3
      `
    : `
        SELECT dc.content, dc.metadata, d.name as doc_name,
               1 - (dc.embedding <=> $1::vector) AS similarity
        FROM document_chunks dc
        JOIN documents d ON d.id = dc.document_id
        WHERE dc.embedding IS NOT NULL
        ORDER BY dc.embedding <=> $1::vector
        LIMIT $2
      `

  const params = projectId
    ? [vectorStr, projectId, limit]
    : [vectorStr, limit]

  const result = await query(sql, params)
  const filtered = result.rows.filter(r => r.similarity > 0.3)

  await setCachedSearch(queryText, projectId, filtered)
  return filtered
}

// ─── Construction du prompt RAG ────────────────
export function buildRAGPrompt(userQuestion, chunks, conversationHistory = []) {
  const context = chunks.length > 0
    ? chunks.map((c, i) => `[Source ${i + 1} — ${c.doc_name}]\n${c.content}`).join('\n\n---\n\n')
    : 'Aucun document disponible pour ce contexte.'

  const systemPrompt = `Tu es MEVA IA, un assistant expert en Suivi & Évaluation (M&E) pour des programmes humanitaires WFP/PAM à Madagascar.

Tu analyses des données de terrain, des rapports de monitoring, des évaluations et des indicateurs de performance.

CONTEXTE DOCUMENTAIRE :
${context}

INSTRUCTIONS :
- Réponds en français, de façon précise et structurée
- Base tes réponses UNIQUEMENT sur le contexte fourni
- Si l'information n'est pas dans le contexte, dis-le clairement
- Cite les sources pertinentes entre [Source X]
- Pour les données chiffrées, sois rigoureux et précis
- Propose des recommandations opérationnelles quand c'est pertinent`

  const messages = [
    { role: 'system', content: systemPrompt },
    ...conversationHistory.slice(-6),
    { role: 'user', content: userQuestion }
  ]

  return messages
}
