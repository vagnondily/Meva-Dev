import { query } from '../db/client.js'
import { generateEmbedding, generateEmbeddingsBatch } from '../services/ollama.js'
import { invalidateProjectSearchCache } from '../services/cache.js'
import { createWriteStream, mkdirSync } from 'fs'
import { pipeline } from 'stream/promises'
import { join } from 'path'
import { randomUUID } from 'crypto'

const UPLOAD_DIR = process.env.UPLOAD_DIR || '/app/uploads'
mkdirSync(UPLOAD_DIR, { recursive: true })

// ─── Extraction de texte ───────────────────────
async function extractText(filePath, fileType) {
  try {
    if (fileType === 'application/pdf') {
      const { default: pdf } = await import('pdf-parse/lib/pdf-parse.js')
      const { readFileSync } = await import('fs')
      const buffer = readFileSync(filePath)
      const data = await pdf(buffer)
      return data.text
    }
    if (fileType?.includes('word') || filePath.endsWith('.docx')) {
      const mammoth = await import('mammoth')
      const result = await mammoth.extractRawText({ path: filePath })
      return result.value
    }
    if (fileType?.includes('spreadsheet') || filePath.endsWith('.xlsx')) {
      const XLSX = await import('xlsx')
      const wb = XLSX.readFile(filePath)
      return wb.SheetNames.map(name => {
        const ws = wb.Sheets[name]
        return `=== Feuille: ${name} ===\n` + XLSX.utils.sheet_to_csv(ws)
      }).join('\n\n')
    }
    if (fileType === 'text/plain' || fileType === 'text/csv') {
      const { readFileSync } = await import('fs')
      return readFileSync(filePath, 'utf-8')
    }
    return null
  } catch (err) {
    console.error('Extraction error:', err.message)
    return null
  }
}

// ─── Découpage en chunks ───────────────────────
function chunkText(text, chunkSize = 800, overlap = 100) {
  const words = text.split(/\s+/)
  const chunks = []
  for (let i = 0; i < words.length; i += chunkSize - overlap) {
    const chunk = words.slice(i, i + chunkSize).join(' ').trim()
    if (chunk.length > 50) chunks.push(chunk)
  }
  return chunks
}

export async function documentRoutes(app) {
  const auth = { preHandler: [app.authenticate] }

  // POST /api/documents/upload
  app.post('/upload', auth, async (request, reply) => {
    const data = await request.file()
    if (!data) return reply.status(400).send({ error: 'Aucun fichier reçu' })

    const { projectId } = request.query
    const fileId = randomUUID()
    const ext = data.filename.split('.').pop()
    const filePath = join(UPLOAD_DIR, `${fileId}.${ext}`)

    // Sauvegarde du fichier
    await pipeline(data.file, createWriteStream(filePath))

    // Enregistrement en DB
    const docResult = await query(
      `INSERT INTO documents (id, project_id, name, file_path, file_type, uploaded_by, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'pending') RETURNING *`,
      [fileId, projectId || null, data.filename, filePath, data.mimetype, request.user.id]
    )
    const doc = docResult.rows[0]

    // Indexation asynchrone (sans bloquer la réponse)
    setImmediate(() => indexDocument(doc))

    return reply.status(201).send({ document: doc, message: 'Upload réussi, indexation en cours...' })
  })

  // Indexation en arrière-plan
  async function indexDocument(doc) {
    try {
      await query('UPDATE documents SET status=$1 WHERE id=$2', ['processing', doc.id])

      const text = await extractText(doc.file_path, doc.file_type)
      if (!text || text.trim().length < 10) {
        await query('UPDATE documents SET status=$1 WHERE id=$2', ['error', doc.id])
        return
      }

      const chunks = chunkText(text)
      console.log(`📄 Indexation: ${doc.name} — ${chunks.length} chunks`)

      const embeddings = await generateEmbeddingsBatch(chunks, 3)

      for (let i = 0; i < chunks.length; i++) {
        if (!embeddings[i]) continue
        try {
          const vectorStr = `[${embeddings[i].join(',')}]`
          await query(
            `INSERT INTO document_chunks (document_id, chunk_index, content, embedding)
             VALUES ($1, $2, $3, $4::vector)`,
            [doc.id, i, chunks[i], vectorStr]
          )
        } catch (err) {
          console.error(`Chunk ${i} insert error:`, err.message)
        }
      }

      await query('UPDATE documents SET status=$1 WHERE id=$2', ['indexed', doc.id])
      await invalidateProjectSearchCache(doc.project_id)
      console.log(`✅ ${doc.name} indexé`)
    } catch (err) {
      console.error('Index error:', err)
      await query('UPDATE documents SET status=$1 WHERE id=$2', ['error', doc.id])
    }
  }

  // GET /api/documents
  app.get('/', auth, async (request, reply) => {
    const { projectId } = request.query
    const result = projectId
      ? await query(
          `SELECT d.*, u.name as uploader,
                  COUNT(dc.id) as chunk_count
           FROM documents d
           LEFT JOIN users u ON u.id = d.uploaded_by
           LEFT JOIN document_chunks dc ON dc.document_id = d.id
           WHERE d.project_id = $1
           GROUP BY d.id, u.name ORDER BY d.created_at DESC`,
          [projectId]
        )
      : await query(
          `SELECT d.*, u.name as uploader,
                  COUNT(dc.id) as chunk_count
           FROM documents d
           LEFT JOIN users u ON u.id = d.uploaded_by
           LEFT JOIN document_chunks dc ON dc.document_id = d.id
           GROUP BY d.id, u.name ORDER BY d.created_at DESC`
        )
    return reply.send({ documents: result.rows })
  })

  // DELETE /api/documents/:id
  app.delete('/:id', auth, async (request, reply) => {
    const docResult = await query('SELECT project_id FROM documents WHERE id = $1', [request.params.id])
    await query('DELETE FROM documents WHERE id = $1', [request.params.id])
    if (docResult.rows[0]) {
      await invalidateProjectSearchCache(docResult.rows[0].project_id)
    }
    return reply.send({ message: 'Document supprimé' })
  })
}
