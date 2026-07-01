import { query } from '../db/client.js'

export async function projectRoutes(app) {
  const auth = { preHandler: [app.authenticate] }

  // GET /api/projects
  app.get('/', auth, async (request, reply) => {
    const result = await query(`
      SELECT p.*, u.name as owner_name,
             COUNT(DISTINCT d.id) as doc_count,
             COUNT(DISTINCT i.id) as indicator_count
      FROM projects p
      LEFT JOIN users u ON u.id = p.owner_id
      LEFT JOIN documents d ON d.project_id = p.id
      LEFT JOIN indicators i ON i.project_id = p.id
      GROUP BY p.id, u.name
      ORDER BY p.created_at DESC
    `)
    return reply.send({ projects: result.rows })
  })

  // GET /api/projects/:id
  app.get('/:id', auth, async (request, reply) => {
    const { id } = request.params
    const result = await query(
      `SELECT p.*, u.name as owner_name FROM projects p
       LEFT JOIN users u ON u.id = p.owner_id
       WHERE p.id = $1`, [id]
    )
    if (!result.rows[0]) return reply.status(404).send({ error: 'Projet introuvable' })
    return reply.send({ project: result.rows[0] })
  })

  // POST /api/projects
  app.post('/', auth, async (request, reply) => {
    const { name, description, program, region } = request.body
    if (!name) return reply.status(400).send({ error: 'Nom requis' })

    const result = await query(
      `INSERT INTO projects (name, description, program, region, owner_id)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [name, description, program, region, request.user.id]
    )
    return reply.status(201).send({ project: result.rows[0] })
  })

  // PUT /api/projects/:id
  app.put('/:id', auth, async (request, reply) => {
    const { id } = request.params
    const { name, description, program, region, status } = request.body

    const result = await query(
      `UPDATE projects SET name=$1, description=$2, program=$3, region=$4, status=$5, updated_at=NOW()
       WHERE id=$6 RETURNING *`,
      [name, description, program, region, status, id]
    )
    if (!result.rows[0]) return reply.status(404).send({ error: 'Projet introuvable' })
    return reply.send({ project: result.rows[0] })
  })

  // DELETE /api/projects/:id
  app.delete('/:id', auth, async (request, reply) => {
    if (request.user.role !== 'admin') {
      return reply.status(403).send({ error: 'Accès refusé' })
    }
    await query('DELETE FROM projects WHERE id = $1', [request.params.id])
    return reply.send({ message: 'Projet supprimé' })
  })
}
