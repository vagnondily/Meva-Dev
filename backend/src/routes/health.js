import { getPool } from '../db/client.js'
import { getRedis } from '../services/redis.js'
import { checkOllama, listModels } from '../services/ollama.js'

export async function healthRoutes(app) {
  // GET /health — simple, pour Docker healthcheck
  app.get('/health', async (request, reply) => {
    return reply.send({ status: 'ok', timestamp: new Date().toISOString() })
  })

  // GET /status — diagnostic complet des services
  app.get('/status', async (request, reply) => {
    const status = {
      backend: true,
      postgres: false,
      redis: false,
      ollama: false,
      models: []
    }

    try {
      await getPool().query('SELECT 1')
      status.postgres = true
    } catch {}

    try {
      await getRedis().ping()
      status.redis = true
    } catch {}

    status.ollama = await checkOllama()
    if (status.ollama) {
      status.models = (await listModels()).map(m => m.name)
    }

    const allHealthy = status.postgres && status.redis && status.ollama
    return reply.status(allHealthy ? 200 : 503).send(status)
  })
}
