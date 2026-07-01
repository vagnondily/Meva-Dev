import { query } from '../db/client.js'
import { searchSimilarChunks, buildRAGPrompt } from '../services/rag.js'
import { streamChat } from '../services/ollama.js'

export async function chatRoutes(app) {
  const auth = { preHandler: [app.authenticate] }

  // GET /api/chat/conversations
  app.get('/conversations', auth, async (request, reply) => {
    const { projectId } = request.query
    const result = projectId
      ? await query(
          `SELECT c.*, COUNT(m.id) as message_count
           FROM conversations c
           LEFT JOIN messages m ON m.conversation_id = c.id
           WHERE c.user_id = $1 AND c.project_id = $2
           GROUP BY c.id ORDER BY c.updated_at DESC`,
          [request.user.id, projectId]
        )
      : await query(
          `SELECT c.*, COUNT(m.id) as message_count
           FROM conversations c
           LEFT JOIN messages m ON m.conversation_id = c.id
           WHERE c.user_id = $1
           GROUP BY c.id ORDER BY c.updated_at DESC`,
          [request.user.id]
        )
    return reply.send({ conversations: result.rows })
  })

  // GET /api/chat/conversations/:id/messages
  app.get('/conversations/:id/messages', auth, async (request, reply) => {
    const result = await query(
      'SELECT * FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC',
      [request.params.id]
    )
    return reply.send({ messages: result.rows })
  })

  // POST /api/chat/conversations
  app.post('/conversations', auth, async (request, reply) => {
    const { projectId, title } = request.body
    const result = await query(
      'INSERT INTO conversations (project_id, user_id, title) VALUES ($1, $2, $3) RETURNING *',
      [projectId || null, request.user.id, title || 'Nouvelle conversation']
    )
    return reply.status(201).send({ conversation: result.rows[0] })
  })

  // DELETE /api/chat/conversations/:id
  app.delete('/conversations/:id', auth, async (request, reply) => {
    await query('DELETE FROM conversations WHERE id = $1 AND user_id = $2', [
      request.params.id, request.user.id
    ])
    return reply.send({ message: 'Conversation supprimée' })
  })

  // POST /api/chat/message — Envoi message + streaming réponse SSE
  app.post('/message', auth, async (request, reply) => {
    const { conversationId, message, projectId } = request.body

    if (!message?.trim()) {
      return reply.status(400).send({ error: 'Message vide' })
    }

    let convId = conversationId
    if (!convId) {
      const newConv = await query(
        'INSERT INTO conversations (project_id, user_id, title) VALUES ($1, $2, $3) RETURNING id',
        [projectId || null, request.user.id, message.substring(0, 60)]
      )
      convId = newConv.rows[0].id
    }

    // Sauvegarde message utilisateur
    await query(
      'INSERT INTO messages (conversation_id, role, content) VALUES ($1, $2, $3)',
      [convId, 'user', message]
    )

    // Historique de conversation
    const historyResult = await query(
      'SELECT role, content FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC LIMIT 10',
      [convId]
    )
    const history = historyResult.rows.map(r => ({ role: r.role, content: r.content }))

    // Recherche RAG
    let sources = []
    try {
      sources = await searchSimilarChunks(message, projectId, 5)
    } catch (err) {
      app.log.warn('Recherche RAG échouée: ' + err.message)
    }

    const messages = buildRAGPrompt(message, sources, history)

    // Streaming SSE
    reply.raw.setHeader('Content-Type', 'text/event-stream')
    reply.raw.setHeader('Cache-Control', 'no-cache')
    reply.raw.setHeader('Connection', 'keep-alive')
    reply.raw.setHeader('X-Conversation-Id', convId)

    let fullResponse = ''

    try {
      for await (const token of streamChat(messages)) {
        fullResponse += token
        reply.raw.write(`data: ${JSON.stringify({ token, conversationId: convId })}\n\n`)
      }
    } catch (err) {
      app.log.error('Erreur streaming Ollama: ' + err.message)
      reply.raw.write(`data: ${JSON.stringify({ error: 'Erreur du modèle IA. Vérifiez qu\'Ollama est démarré.' })}\n\n`)
      reply.raw.end()
      return
    }

    // Sauvegarde réponse complète
    await query(
      'INSERT INTO messages (conversation_id, role, content, sources) VALUES ($1, $2, $3, $4)',
      [convId, 'assistant', fullResponse, JSON.stringify(sources.map(s => ({ doc: s.doc_name, similarity: s.similarity })))]
    )
    await query('UPDATE conversations SET updated_at = NOW() WHERE id = $1', [convId])

    reply.raw.write(`data: ${JSON.stringify({ done: true, sources: sources.map(s => s.doc_name) })}\n\n`)
    reply.raw.end()
  })
}
