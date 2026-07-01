import Fastify from 'fastify'
import cors from '@fastify/cors'
import jwt from '@fastify/jwt'
import multipart from '@fastify/multipart'
import { authRoutes } from './routes/auth.js'
import { projectRoutes } from './routes/projects.js'
import { documentRoutes } from './routes/documents.js'
import { chatRoutes } from './routes/chat.js'
import { indicatorRoutes } from './routes/indicators.js'
import { alertRoutes } from './routes/alerts.js'
import { exportRoutes } from './routes/export.js'
import { dashboardRoutes } from './routes/dashboard.js'
import { adminRoutes } from './routes/admin.js'
import { trainingRoutes } from './routes/training.js'
import { healthRoutes } from './routes/health.js'
import { initDB } from './db/client.js'
import { seedDefaultAdmin } from './db/seed.js'
import { initRedis } from './services/redis.js'

const app = Fastify({
  logger: {
    level: process.env.NODE_ENV === 'production' ? 'warn' : 'info'
  },
  bodyLimit: 200 * 1024 * 1024 // 200MB — pour les gros fichiers
})

await app.register(cors, { origin: true, credentials: true })
await app.register(jwt, { secret: process.env.JWT_SECRET || 'meva-secret-change-this' })
await app.register(multipart, { limits: { fileSize: 200 * 1024 * 1024 } })

// ─── Décorateur auth ───────────────────────────────────────────
app.decorate('authenticate', async function (request, reply) {
  try {
    await request.jwtVerify()
  } catch {
    reply.status(401).send({ error: 'Non autorisé', message: 'Token invalide ou expiré' })
  }
})

// ─── Routes ────────────────────────────────────────────────────
await app.register(healthRoutes,    { prefix: '/' })
await app.register(authRoutes,      { prefix: '/api/auth' })
await app.register(projectRoutes,   { prefix: '/api/projects' })
await app.register(documentRoutes,  { prefix: '/api/documents' })
await app.register(chatRoutes,      { prefix: '/api/chat' })
await app.register(indicatorRoutes, { prefix: '/api/indicators' })
await app.register(alertRoutes,     { prefix: '/api/alerts' })
await app.register(exportRoutes,    { prefix: '/api/export' })
await app.register(dashboardRoutes, { prefix: '/api/dashboard' })
await app.register(adminRoutes,     { prefix: '/api/admin' })
await app.register(trainingRoutes,  { prefix: '/api/training' })

// ─── Démarrage ─────────────────────────────────────────────────
const start = async () => {
  try {
    await initDB()
    await seedDefaultAdmin()
    await initRedis()
    await app.listen({ port: parseInt(process.env.PORT || '4000'), host: '0.0.0.0' })
    console.log('✅ MEVA Backend démarré sur le port 4000')
  } catch (err) {
    app.log.error(err)
    process.exit(1)
  }
}
start()
