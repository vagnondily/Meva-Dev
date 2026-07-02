// server/routes/auth.route.js
//
// Authentification minimale par email/mot de passe. À adapter si
// Meva-Dev a déjà un système d'auth (SSO WFP, etc.) — dans ce cas,
// ignorer ce fichier et brancher le plugin JWT existant à la place.

const bcrypt = require("bcryptjs");

module.exports = async function authRoutes(fastify) {
  const pool = fastify.pg;

  fastify.post("/api/auth/login", async (req, reply) => {
    const { email, password } = req.body;
    const { rows } = await pool.query(
      `SELECT id, email, full_name, role, is_active, password_hash FROM users WHERE email = $1`,
      [email]
    );
    const user = rows[0];
    if (!user || !user.is_active) {
      return reply.code(401).send({ error: "Identifiants invalides" });
    }

    const valid = await bcrypt.compare(password, user.password_hash || "");
    if (!valid) return reply.code(401).send({ error: "Identifiants invalides" });

    await pool.query(`UPDATE users SET last_login_at = now() WHERE id = $1`, [user.id]);

    const token = fastify.jwt.sign({ sub: user.id, role: user.role }, { expiresIn: "12h" });
    return {
      token,
      user: { id: user.id, email: user.email, name: user.full_name, role: user.role },
    };
  });

  fastify.get("/api/auth/me", { preHandler: [fastify.authenticate] }, async (req) => {
    return req.user;
  });

  // Création du tout premier superuser (à désactiver / protéger après le
  // setup initial — ex: n'autoriser que si aucun superuser n'existe encore).
  fastify.post("/api/auth/bootstrap-superuser", async (req, reply) => {
    const { rows: existing } = await pool.query(
      `SELECT 1 FROM users WHERE role = 'superuser' LIMIT 1`
    );
    if (existing.length) {
      return reply.code(403).send({ error: "Un superuser existe déjà" });
    }

    const { name, email, password } = req.body;
    const passwordHash = await bcrypt.hash(password, 12);
    const { rows } = await pool.query(
      `INSERT INTO users (email, full_name, role, password_hash) VALUES ($1, $2, 'superuser', $3) RETURNING id, email, full_name, role`,
      [email, name, passwordHash]
    );
    return rows[0];
  });
};
