const OLLAMA_URL = process.env.OLLAMA_URL || 'http://ollama:11434'
const DEFAULT_MODEL = process.env.OLLAMA_DEFAULT_MODEL || 'qwen2.5:7b'
const EMBED_MODEL = process.env.OLLAMA_EMBED_MODEL || 'nomic-embed-text'
const NUM_THREAD = parseInt(process.env.OLLAMA_NUM_THREAD || '8')

// ─── Génération de texte (streaming SSE) ───────
export async function* streamChat(messages, model = DEFAULT_MODEL) {
  const response = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      options: {
        num_thread: NUM_THREAD,
        num_ctx: 4096,        // contexte limité = moins de RAM, plus rapide sur CPU
        num_batch: 256,       // taille de batch optimisée CPU
        temperature: 0.3,
        top_p: 0.9,
        top_k: 40,
        repeat_penalty: 1.1,
        num_predict: 1024
      }
    })
  })

  if (!response.ok) {
    throw new Error(`Ollama error: ${response.statusText}`)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    const chunk = decoder.decode(value)
    const lines = chunk.split('\n').filter(Boolean)

    for (const line of lines) {
      try {
        const data = JSON.parse(line)
        if (data.message?.content) {
          yield data.message.content
        }
      } catch {}
    }
  }
}

// ─── Génération d'embeddings vectoriels ────────
export async function generateEmbedding(text) {
  const response = await fetch(`${OLLAMA_URL}/api/embeddings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: EMBED_MODEL,
      prompt: text.substring(0, 2000)
    })
  })

  if (!response.ok) {
    throw new Error(`Embedding error: ${response.statusText}`)
  }

  const data = await response.json()
  return data.embedding
}

// ─── Embeddings en lot avec concurrence limitée ────
// Évite de saturer le CPU en lançant tous les chunks d'un coup ;
// traite par groupes de N en parallèle (N = cœurs disponibles / 2).
export async function generateEmbeddingsBatch(texts, concurrency = 3) {
  const results = new Array(texts.length)
  let cursor = 0

  async function worker() {
    while (cursor < texts.length) {
      const i = cursor++
      try {
        results[i] = await generateEmbedding(texts[i])
      } catch (err) {
        results[i] = null
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker))
  return results
}

// ─── Liste des modèles disponibles ─────────────
export async function listModels() {
  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`)
    const data = await res.json()
    return data.models || []
  } catch {
    return []
  }
}

// ─── Vérification santé Ollama ─────────────────
export async function checkOllama() {
  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(3000) })
    return res.ok
  } catch {
    return false
  }
}
