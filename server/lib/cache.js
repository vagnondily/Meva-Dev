// server/lib/cache.js
//
// Cache Redis centralisé. Trois usages concrets :
//   1. Cache des embeddings : éviter de rappeler meva-embed pour un texte
//      déjà embeddé (le RAG répète souvent des questions similaires).
//   2. Cache des résultats de retrieval vectoriel par conversation, pour
//      ne pas refaire la recherche pgvector à chaque frappe si la question
//      n'a pas changé (debounce côté UI + cache côté serveur).
//   3. Cache des profils de dataset (liste des variables) pour éviter de
//      re-router sur Postgres à chaque ouverture de la page Analyse avancée.
//
// TTL courts et volontairement simples : le cache est un accélérateur,
// jamais la source de vérité (toujours re-lisible depuis Postgres/Ollama
// si absent ou expiré).

const crypto = require("crypto");

const DEFAULT_TTL = 60 * 60; // 1h
const EMBEDDING_TTL = 60 * 60 * 24 * 7; // 7j — le texte->embedding ne change jamais pour un texte donné
const RETRIEVAL_TTL = 60 * 5; // 5 min
const DATASET_PROFILE_TTL = 60 * 30; // 30 min

function hashKey(text) {
  return crypto.createHash("sha256").update(text).digest("hex").slice(0, 32);
}

function buildCache(redisClient) {
  async function get(key) {
    const raw = await redisClient.get(key);
    return raw ? JSON.parse(raw) : null;
  }

  async function set(key, value, ttlSeconds = DEFAULT_TTL) {
    await redisClient.set(key, JSON.stringify(value), "EX", ttlSeconds);
  }

  async function del(key) {
    await redisClient.del(key);
  }

  return {
    // ---------- Embeddings ----------
    async getCachedEmbedding(text) {
      return get(`embed:${hashKey(text)}`);
    },
    async setCachedEmbedding(text, embedding) {
      return set(`embed:${hashKey(text)}`, embedding, EMBEDDING_TTL);
    },

    // ---------- Retrieval (project + knowledge chunks) ----------
    async getCachedRetrieval(projectId, questionText) {
      return get(`retrieval:${projectId}:${hashKey(questionText)}`);
    },
    async setCachedRetrieval(projectId, questionText, payload) {
      return set(`retrieval:${projectId}:${hashKey(questionText)}`, payload, RETRIEVAL_TTL);
    },

    // ---------- Profils de dataset ----------
    async getCachedDatasetProfile(datasetId) {
      return get(`dataset-profile:${datasetId}`);
    },
    async setCachedDatasetProfile(datasetId, profile) {
      return set(`dataset-profile:${datasetId}`, profile, DATASET_PROFILE_TTL);
    },
    async invalidateDatasetProfile(datasetId) {
      return del(`dataset-profile:${datasetId}`);
    },

    // ---------- Liste des utilisateurs (invalidée à chaque écriture) ----------
    async getCachedUserList() {
      return get("admin:users:list");
    },
    async setCachedUserList(users) {
      return set("admin:users:list", users, 60);
    },
    async invalidateUserList() {
      return del("admin:users:list");
    },
  };
}

module.exports = { buildCache };
