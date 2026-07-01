import { query } from '../db/client.js'

export async function dashboardRoutes(app) {
  const auth = { preHandler: [app.authenticate] }

  // GET /api/dashboard/overview — vue globale toutes plateformes
  app.get('/overview', auth, async (request, reply) => {
    const [projects, documents, indicators, alerts, conversations] = await Promise.all([
      query(`SELECT status, COUNT(*) as count FROM projects GROUP BY status`),
      query(`SELECT status, COUNT(*) as count FROM documents GROUP BY status`),
      query(`SELECT COUNT(*) as count FROM indicators`),
      query(`SELECT severity, COUNT(*) as count FROM alerts WHERE acknowledged = FALSE GROUP BY severity`),
      query(`SELECT COUNT(*) as count FROM conversations`)
    ])

    return reply.send({
      projects: projects.rows,
      documents: documents.rows,
      indicatorsCount: parseInt(indicators.rows[0]?.count || 0),
      alerts: alerts.rows,
      conversationsCount: parseInt(conversations.rows[0]?.count || 0)
    })
  })

  // GET /api/dashboard/activity — activité des 30 derniers jours
  app.get('/activity', auth, async (request, reply) => {
    const [docsActivity, msgActivity, valuesActivity] = await Promise.all([
      query(`
        SELECT DATE(created_at) as date, COUNT(*) as count
        FROM documents WHERE created_at > NOW() - INTERVAL '30 days'
        GROUP BY DATE(created_at) ORDER BY date
      `),
      query(`
        SELECT DATE(created_at) as date, COUNT(*) as count
        FROM messages WHERE created_at > NOW() - INTERVAL '30 days' AND role = 'user'
        GROUP BY DATE(created_at) ORDER BY date
      `),
      query(`
        SELECT DATE(collected_at) as date, COUNT(*) as count
        FROM indicator_values WHERE collected_at > NOW() - INTERVAL '30 days'
        GROUP BY DATE(collected_at) ORDER BY date
      `)
    ])

    return reply.send({
      documents: docsActivity.rows,
      messages: msgActivity.rows,
      indicatorValues: valuesActivity.rows
    })
  })

  // GET /api/dashboard/projects-comparison — comparaison multi-projets
  app.get('/projects-comparison', auth, async (request, reply) => {
    const result = await query(`
      SELECT p.id, p.name, p.region, p.program,
             COUNT(DISTINCT d.id) as doc_count,
             COUNT(DISTINCT i.id) as indicator_count,
             COUNT(DISTINCT CASE WHEN a.acknowledged = FALSE THEN a.id END) as open_alerts
      FROM projects p
      LEFT JOIN documents d ON d.project_id = p.id
      LEFT JOIN indicators i ON i.project_id = p.id
      LEFT JOIN alerts a ON a.project_id = p.id
      GROUP BY p.id
      ORDER BY p.created_at DESC
    `)
    return reply.send({ projects: result.rows })
  })

  // GET /api/dashboard/regions — répartition géographique
  app.get('/regions', auth, async (request, reply) => {
    const result = await query(`
      SELECT region, COUNT(*) as project_count
      FROM projects WHERE region IS NOT NULL
      GROUP BY region ORDER BY project_count DESC
    `)
    return reply.send({ regions: result.rows })
  })
}
