// server/server.js
//
// Point d'entrée du backend MEVA. Assemble : Postgres, CORS, upload
// multipart, auth JWT (peuple request.user pour les middlewares de rôle),
// et les routes métier (chat, datasets).

const Fastify = require("fastify");
const cors = require("@fastify/cors");
const jwt = require("@fastify/jwt");
const multipart = require("@fastify/multipart");
const { Pool } = require("pg");
const Redis = require("ioredis");

const { buildCache } = require("./lib/cache");

const authRoutes = require("./routes/auth.route");
const projectsRoutes = require("./routes/projects.route");
const chatRoutes = require("./routes/chat.route");
const datasetRoutes = require("./routes/datasets.route");
const knowledgeRoutes = require("./routes/knowledge.route");
const usersRoutes = require("./routes/users.route");

const PORT = process.env.PORT || 4000;

async function buildServer() {
  const fastify = Fastify({ logger: true });

  // ---------- Postgres ----------
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  fastify.decorate("pg", pool);

  // ---------- Redis (cache) ----------
  const redisClient = new Redis(process.env.REDIS_URL || "redis://redis:6379", {
    maxRetriesPerRequest: 3,
  });
  redisClient.on("error", (err) => fastify.log.error({ err }, "Erreur Redis"));
  fastify.decorate("redis", redisClient);
  fastify.decorate("cache", buildCache(redisClient));

  // ---------- Plugins ----------
  await fastify.register(cors, {
    origin: process.env.CORS_ORIGIN?.split(",") || true,
    credentials: true,
  });

  await fastify.register(jwt, {
    secret: process.env.JWT_SECRET || "change_this_in_production",
  });

  await fastify.register(multipart, {
    limits: { fileSize: 200 * 1024 * 1024 }, // 200 Mo, à ajuster selon tes exports SPSS/zip
  });

  // ---------- Auth : peuple request.user à partir du JWT ----------
  // Toute route qui a besoin d'un utilisateur authentifié doit appeler
  // `await request.jwtVerify()` en preHandler, OU on le fait globalement
  // ici pour les routes /api/* (hors /api/auth/*).
  fastify.decorate("authenticate", async (request, reply) => {
    try {
      await request.jwtVerify();
      // request.user est peuplé par le plugin JWT à partir du payload
      // signé au login (voir routes/auth.route.js à créer si absent).
      const { rows } = await pool.query(
        `SELECT id, email, full_name, role, is_active FROM users WHERE id = $1`,
        [request.user.sub]
      );
      if (!rows.length) return reply.code(401).send({ error: "Utilisateur inconnu" });
      request.user = rows[0];
    } catch (err) {
      return reply.code(401).send({ error: "Token invalide ou expiré" });
    }
  });

  fastify.addHook("onRequest", async (request, reply) => {
    if (request.url.startsWith("/api/auth/") || request.url === "/health") return;
    if (request.url.startsWith("/api/")) {
      await fastify.authenticate(request, reply);
    }
  });

  // ---------- Routes ----------
  await fastify.register(authRoutes);
  await fastify.register(projectsRoutes);
  await fastify.register(chatRoutes);
  await fastify.register(datasetRoutes);
  await fastify.register(knowledgeRoutes);
  await fastify.register(usersRoutes);

  fastify.get("/health", async () => ({ status: "ok" }));

  fastify.addHook("onClose", async () => {
    await pool.end();
    redisClient.disconnect();
  });

  return fastify;
}

buildServer()
  .then((fastify) => fastify.listen({ port: PORT, host: "0.0.0.0" }))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
