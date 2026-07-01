import { query } from '../db/client.js'

export async function alertRoutes(app) {
  const auth = { preHandler: [app.authenticate] }

  // GET /api/alerts?projectId=&acknowledged=
  app.get('/', auth, async (request, reply) => {
    const { projectId, acknowledged } = request.query

    let sql = `
      SELECT a.*, i.name as indicator_name, i.unit
      FROM alerts a
      LEFT JOIN indicators i ON i.id = a.indicator_id
      WHERE 1=1
    `
    const params = []

    if (projectId) {
      params.push(projectId)
      sql += ` AND a.project_id = $${params.length}`
    }
    if (acknowledged !== undefined) {
      params.push(acknowledged === 'true')
      sql += ` AND a.acknowledged = $${params.length}`
    }

    sql += ' ORDER BY a.created_at DESC LIMIT 100'

    const result = await query(sql, params)
    return reply.send({ alerts: result.rows })
  })

  // GET /api/alerts/count?projectId=
  app.get('/count', auth, async (request, reply) => {
    const { projectId } = request.query
    const sql = projectId
      ? `SELECT severity, COUNT(*) as count FROM alerts WHERE project_id = $1 AND acknowledged = FALSE GROUP BY severity`
      : `SELECT severity, COUNT(*) as count FROM alerts WHERE acknowledged = FALSE GROUP BY severity`
    const result = await query(sql, projectId ? [projectId] : [])

    const counts = { critical: 0, warning: 0, info: 0 }
    result.rows.forEach(r => { counts[r.severity] = parseInt(r.count) })

    return reply.send({ counts, total: counts.critical + counts.warning + counts.info })
  })

  // PUT /api/alerts/:id/acknowledge
  app.put('/:id/acknowledge', auth, async (request, reply) => {
    const result = await query(
      `UPDATE alerts SET acknowledged = TRUE, acknowledged_by = $1 WHERE id = $2 RETURNING *`,
      [request.user.id, request.params.id]
    )
    if (!result.rows[0]) return reply.status(404).send({ error: 'Alerte introuvable' })
    return reply.send({ alert: result.rows[0] })
  })

  // PUT /api/alerts/acknowledge-all?projectId=
  app.put('/acknowledge-all', auth, async (request, reply) => {
    const { projectId } = request.query
    const sql = projectId
      ? `UPDATE alerts SET acknowledged = TRUE, acknowledged_by = $1 WHERE project_id = $2 AND acknowledged = FALSE`
      : `UPDATE alerts SET acknowledged = TRUE, acknowledged_by = $1 WHERE acknowledged = FALSE`
    await query(sql, projectId ? [request.user.id, projectId] : [request.user.id])
    return reply.send({ message: 'Toutes les alertes ont été marquées comme lues' })
  })
}
