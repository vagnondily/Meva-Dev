// server/routes/projects.route.js

const { requireMinRole } = require("../middleware/auth");

module.exports = async function projectsRoutes(fastify) {
  const pool = fastify.pg;

  fastify.get("/api/projects", async (req) => {
    const { rows } = await pool.query(
      req.user.role === "superuser" || req.user.role === "admin"
        ? `SELECT * FROM projects ORDER BY updated_at DESC`
        : `SELECT p.* FROM projects p
           JOIN project_members pm ON pm.project_id = p.id
           WHERE pm.user_id = $1 ORDER BY p.updated_at DESC`,
      req.user.role === "superuser" || req.user.role === "admin" ? [] : [req.user.id]
    );
    return rows;
  });

  fastify.post(
    "/api/projects",
    { preHandler: [requireMinRole("analyst")] },
    async (req) => {
      const { name, activity, description } = req.body;
      const { rows } = await pool.query(
        `INSERT INTO projects (name, activity, description, created_by) VALUES ($1, $2, $3, $4) RETURNING *`,
        [name, activity || null, description || null, req.user.id]
      );
      await pool.query(
        `INSERT INTO project_members (project_id, user_id, project_role) VALUES ($1, $2, 'owner')`,
        [rows[0].id, req.user.id]
      );
      return rows[0];
    }
  );
};
