import { getRedis } from './redis.js'
import crypto from 'crypto'

const DEFAULT_TTL = 60 * 30 // 30 minutes

function hashKey(input) {
  return crypto.createHash('sha1').update(input).digest('hex')
}

// ─── Cache générique get/set avec TTL ──────────
export async function cacheGet(key) {
  try {
    const redis = getRedis()
    const val = await redis.get(key)
    return val ? JSON.parse(val) : null
  } catch {
    return null
  }
}

export async function cacheSet(key, value, ttl = DEFAULT_TTL) {
  try {
    const redis = getRedis()
    await redis.set(key, JSON.stringify(value), 'EX', ttl)
  } catch {
    // Le cache est un best-effort : on n'interrompt jamais une requête pour ça
  }
}

export async function cacheDel(pattern) {
  try {
    const redis = getRedis()
    const keys = await redis.keys(pattern)
    if (keys.length) await redis.del(...keys)
  } catch {}
}

// ─── Cache spécifique : embeddings de questions ────
// Évite de regénérer l'embedding si la même question (ou une très proche
// reformulation textuelle exacte) a déjà été posée récemment.
export async function getCachedEmbedding(text) {
  const key = `embed:${hashKey(text)}`
  return cacheGet(key)
}

export async function setCachedEmbedding(text, embedding) {
  const key = `embed:${hashKey(text)}`
  await cacheSet(key, embedding, 60 * 60 * 6) // 6h, les embeddings ne changent pas
}

// ─── Cache des résultats de recherche vectorielle ──
export async function getCachedSearch(queryText, projectId) {
  const key = `search:${projectId || 'global'}:${hashKey(queryText)}`
  return cacheGet(key)
}

export async function setCachedSearch(queryText, projectId, results) {
  const key = `search:${projectId || 'global'}:${hashKey(queryText)}`
  await cacheSet(key, results, 60 * 10) // 10 min : les documents peuvent changer
}

// ─── Invalidation lors d'un nouvel upload/suppression de document ──
export async function invalidateProjectSearchCache(projectId) {
  await cacheDel(`search:${projectId || 'global'}:*`)
}
