import { query } from '../db/client.js'
import { checkIndicatorThresholds } from '../services/alerts.js'

export async function indicatorRoutes(app) {
  const auth = { preHandler: [app.authenticate] }

  // GET /api/indicators?projectId=
  app.get('/', auth, async (request, reply) => {
    const { projectId } = request.query
    if (!projectId) return reply.status(400).send({ error: 'projectId requis' })

    const result = await query(
      `SELECT i.*,
              (SELECT json_agg(v ORDER BY v.collected_at)
               FROM (SELECT value, period, collected_at, notes
                     FROM indicator_values WHERE indicator_id = i.id) v) as values
       FROM indicators i
       WHERE i.project_id = $1
       ORDER BY i.created_at DESC`,
      [projectId]
    )
    return reply.send({ indicators: result.rows })
  })

  // POST /api/indicators
  app.post('/', auth, async (request, reply) => {
    const { projectId, name, description, category, unit, baseline, target, alertThresholdLow, alertThresholdHigh } = request.body
    if (!projectId || !name) {
      return reply.status(400).send({ error: 'projectId et name requis' })
    }

    const result = await query(
      `INSERT INTO indicators (project_id, name, description, category, unit, baseline, target, alert_threshold_low, alert_threshold_high)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [projectId, name, description, category, unit, baseline, target, alertThresholdLow || null, alertThresholdHigh || null]
    )
    return reply.status(201).send({ indicator: result.rows[0] })
  })

  // PUT /api/indicators/:id
  app.put('/:id', auth, async (request, reply) => {
    const { name, description, category, unit, baseline, target, alertThresholdLow, alertThresholdHigh } = request.body
    const result = await query(
      `UPDATE indicators SET name=$1, description=$2, category=$3, unit=$4, baseline=$5, target=$6,
       alert_threshold_low=$7, alert_threshold_high=$8 WHERE id=$9 RETURNING *`,
      [name, description, category, unit, baseline, target, alertThresholdLow || null, alertThresholdHigh || null, request.params.id]
    )
    if (!result.rows[0]) return reply.status(404).send({ error: 'Indicateur introuvable' })
    return reply.send({ indicator: result.rows[0] })
  })

  // POST /api/indicators/:id/values
  app.post('/:id/values', auth, async (request, reply) => {
    const { value, period, notes } = request.body
    if (value === undefined || !period) {
      return reply.status(400).send({ error: 'value et period requis' })
    }

    const result = await query(
      `INSERT INTO indicator_values (indicator_id, value, period, notes)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [request.params.id, value, period, notes]
    )

    const newAlerts = await checkIndicatorThresholds(request.params.id, value)

    return reply.status(201).send({ value: result.rows[0], alerts: newAlerts })
  })

  // DELETE /api/indicators/:id
  app.delete('/:id', auth, async (request, reply) => {
    await query('DELETE FROM indicators WHERE id = $1', [request.params.id])
    return reply.send({ message: 'Indicateur supprimé' })
  })

  // GET /api/indicators/:id/values
  app.get('/:id/values', auth, async (request, reply) => {
    const result = await query(
      'SELECT * FROM indicator_values WHERE indicator_id = $1 ORDER BY collected_at ASC',
      [request.params.id]
    )
    return reply.send({ values: result.rows })
  })
}
