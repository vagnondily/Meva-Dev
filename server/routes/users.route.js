// server/routes/users.route.js
//
// Gestion des utilisateurs, réservée au superuser. Chaque action
// (invitation, changement de rôle, activation/désactivation) est
// tracée dans admin_audit_log. La liste est mise en cache (courte durée)
// et invalidée à chaque écriture.

const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { requireRole } = require("../middleware/auth");

module.exports = async function usersRoutes(fastify) {
  const pool = fastify.pg;
  const cache = fastify.cache;

  fastify.get(
    "/api/admin/users",
    { preHandler: [requireRole("superuser")] },
    async () => {
      const cached = await cache?.getCachedUserList();
      if (cached) return cached;

      const { rows } = await pool.query(
        `SELECT id, email, full_name, role, is_active, last_login_at, created_at
         FROM users ORDER BY created_at DESC`
      );
      await cache?.setCachedUserList(rows);
      return rows;
    }
  );

  fastify.post(
    "/api/admin/users",
    { preHandler: [requireRole("superuser")] },
    async (req, reply) => {
      const { name, email, role } = req.body;
      if (!["superuser", "admin", "analyst", "observer"].includes(role)) {
        return reply.code(400).send({ error: "Rôle invalide" });
      }

      // Mot de passe temporaire aléatoire — à remplacer par un vrai flux
      // d'invitation par email (lien d'activation) une fois le SMTP WFP
      // branché. En attendant, il est retourné une seule fois ici.
      const tempPassword = crypto.randomBytes(9).toString("base64url");
      const passwordHash = await bcrypt.hash(tempPassword, 12);

      const { rows } = await pool.query(
        `INSERT INTO users (email, full_name, role, password_hash, invited_by)
         VALUES ($1, $2, $3, $4, $5) RETURNING id, email, full_name, role, is_active, created_at`,
        [email, name, role, passwordHash, req.user.id]
      );

      await pool.query(
        `INSERT INTO admin_audit_log (actor_id, action, target_user_id, details)
         VALUES ($1, 'user.invited', $2, $3)`,
        [req.user.id, rows[0].id, JSON.stringify({ role })]
      );

      await cache?.invalidateUserList();
      return { ...rows[0], tempPassword };
    }
  );

  fastify.patch(
    "/api/admin/users/:id",
    { preHandler: [requireRole("superuser")] },
    async (req, reply) => {
      const { id } = req.params;
      const { role, is_active } = req.body;

      if (id === req.user.id && is_active === false) {
        return reply.code(400).send({ error: "Impossible de se désactiver soi-même" });
      }

      const updates = [];
      const params = [];
      let idx = 1;

      if (role !== undefined) {
        updates.push(`role = $${idx++}`);
        params.push(role);
      }
      if (is_active !== undefined) {
        updates.push(`is_active = $${idx++}`);
        params.push(is_active);
      }
      if (!updates.length) return reply.code(400).send({ error: "Rien à mettre à jour" });

      params.push(id);
      const { rows } = await pool.query(
        `UPDATE users SET ${updates.join(", ")} WHERE id = $${idx}
         RETURNING id, email, full_name, role, is_active`,
        params
      );
      if (!rows.length) return reply.code(404).send({ error: "Utilisateur introuvable" });

      await pool.query(
        `INSERT INTO admin_audit_log (actor_id, action, target_user_id, details)
         VALUES ($1, $2, $3, $4)`,
        [
          req.user.id,
          role !== undefined ? "user.role_changed" : "user.deactivated",
          id,
          JSON.stringify({ role, is_active }),
        ]
      );

      await cache?.invalidateUserList();
      return rows[0];
    }
  );

  fastify.get(
    "/api/admin/audit-log",
    { preHandler: [requireRole("superuser")] },
    async () => {
      const { rows } = await pool.query(
        `SELECT al.*, actor.full_name AS actor_name, target.full_name AS target_name
         FROM admin_audit_log al
         LEFT JOIN users actor ON actor.id = al.actor_id
         LEFT JOIN users target ON target.id = al.target_user_id
         ORDER BY al.created_at DESC LIMIT 200`
      );
      return rows;
    }
  );
};
