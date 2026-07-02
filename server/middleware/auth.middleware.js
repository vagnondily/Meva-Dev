// server/middleware/auth.js
//
// Middleware d'autorisation par rôle. Suppose qu'un plugin d'auth en
// amont (JWT / session) a déjà peuplé request.user = { id, role, ... }.
//
// Usage dans une route :
//   fastify.get("/api/admin/users", { preHandler: requireRole("superuser") }, handler)
//   fastify.post("/api/projects", { preHandler: requireRole(["superuser", "admin"]) }, handler)

const ROLE_RANK = {
  observer: 0,
  analyst: 1,
  admin: 2,
  superuser: 3,
};

function requireRole(allowed) {
  const allowedRoles = Array.isArray(allowed) ? allowed : [allowed];

  return async function (request, reply) {
    const user = request.user;
    if (!user) {
      return reply.code(401).send({ error: "Authentification requise" });
    }
    if (!user.is_active) {
      return reply.code(403).send({ error: "Compte désactivé" });
    }
    if (!allowedRoles.includes(user.role)) {
      return reply.code(403).send({
        error: `Action réservée à : ${allowedRoles.join(", ")}`,
      });
    }
  };
}

// Variante hiérarchique : autorise le rôle demandé ET tout rôle supérieur.
// Ex: requireMinRole("admin") laisse passer admin ET superuser.
function requireMinRole(minRole) {
  const minRank = ROLE_RANK[minRole];
  return async function (request, reply) {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentification requise" });
    if (!user.is_active) return reply.code(403).send({ error: "Compte désactivé" });
    if (ROLE_RANK[user.role] < minRank) {
      return reply.code(403).send({ error: `Rôle minimum requis : ${minRole}` });
    }
  };
}

// Vérifie que l'utilisateur a accès au projet visé (via project_members),
// sauf superuser/admin qui voient tout. À utiliser sur les routes
// /api/projects/:projectId/*
function requireProjectAccess(pool) {
  return async function (request, reply) {
    const user = request.user;
    const { projectId } = request.params;
    if (!user) return reply.code(401).send({ error: "Authentification requise" });
    if (["superuser", "admin"].includes(user.role)) return; // accès global

    const { rows } = await pool.query(
      `SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = $2`,
      [projectId, user.id]
    );
    if (!rows.length) {
      return reply.code(403).send({ error: "Accès non autorisé à ce projet" });
    }
  };
}

module.exports = { requireRole, requireMinRole, requireProjectAccess, ROLE_RANK };
