import { query } from '../db/client.js'

export async function trainingRoutes(app) {
  const auth = { preHandler: [app.authenticate] }

  // ─── EXEMPLES D'ENTRAÎNEMENT ──────────────────────────────────

  // POST /api/training/examples — ajouter une correction validée
  app.post('/examples', auth, async (req, reply) => {
    const { project_id, context_type, user_input, bad_response, good_response, tags } = req.body
    if (!user_input || !good_response) return reply.status(400).send({ error: 'user_input et good_response requis' })

    const res = await query(
      `INSERT INTO ai_training_examples (project_id, context_type, user_input, bad_response, good_response, tags, validated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [project_id || null, context_type || 'chat', user_input, bad_response || null, good_response, JSON.stringify(tags || []), req.user.id]
    )
    return reply.status(201).send({ example: res.rows[0] })
  })

  // GET /api/training/examples?project_id=
  app.get('/examples', auth, async (req, reply) => {
    const { project_id } = req.query
    const sql = project_id
      ? `SELECT e.*, u.name as validated_by_name FROM ai_training_examples e LEFT JOIN users u ON u.id=e.validated_by WHERE e.project_id=$1 OR e.project_id IS NULL ORDER BY e.created_at DESC`
      : `SELECT e.*, u.name as validated_by_name FROM ai_training_examples e LEFT JOIN users u ON u.id=e.validated_by ORDER BY e.created_at DESC`
    const res = await query(sql, project_id ? [project_id] : [])
    return reply.send({ examples: res.rows })
  })

  // DELETE /api/training/examples/:id
  app.delete('/examples/:id', auth, async (req, reply) => {
    await query('DELETE FROM ai_training_examples WHERE id=$1', [req.params.id])
    return reply.send({ message: 'Exemple supprimé' })
  })

  // ─── STYLE DE RAPPORT PAR PROJET ────────────────────────────

  // GET /api/training/report-style/:project_id
  app.get('/report-style/:project_id', auth, async (req, reply) => {
    const res = await query('SELECT * FROM project_report_styles WHERE project_id=$1', [req.params.project_id])
    return reply.send({ style: res.rows[0] || null })
  })

  // PUT /api/training/report-style/:project_id
  app.put('/report-style/:project_id', auth, async (req, reply) => {
    const { report_type, language, tone, sections, color_palette, logo_base64, instructions } = req.body
    const res = await query(`
      INSERT INTO project_report_styles (project_id, report_type, language, tone, sections, color_palette, logo_base64, instructions)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT (project_id) DO UPDATE SET
        report_type=$2, language=$3, tone=$4, sections=$5,
        color_palette=$6, logo_base64=$7, instructions=$8, updated_at=NOW()
      RETURNING *
    `, [
      req.params.project_id, report_type, language || 'fr', tone || 'professional',
      JSON.stringify(sections || []), JSON.stringify(color_palette || {}),
      logo_base64 || null, instructions || null
    ])
    return reply.send({ style: res.rows[0] })
  })

  // ─── PROJECT KNOWLEDGE (base de connaissances projet) ─────────

  // GET /api/training/knowledge?project_id=
  app.get('/knowledge', auth, async (req, reply) => {
    const { project_id } = req.query
    if (!project_id) return reply.status(400).send({ error: 'project_id requis' })
    const res = await query(
      `SELECT k.*, u.name as validated_by_name FROM project_knowledge k
       LEFT JOIN users u ON u.id=k.validated_by
       WHERE k.project_id=$1 AND k.is_active=TRUE
       ORDER BY k.knowledge_type, k.created_at DESC`,
      [project_id]
    )
    return reply.send({ knowledge: res.rows })
  })

  // POST /api/training/knowledge
  app.post('/knowledge', auth, async (req, reply) => {
    const { project_id, knowledge_type, title, content } = req.body
    if (!project_id || !title || !content) return reply.status(400).send({ error: 'project_id, title, content requis' })

    const res = await query(
      `INSERT INTO project_knowledge (project_id, knowledge_type, title, content, validated_by)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [project_id, knowledge_type || 'methodology', title, content, req.user.id]
    )
    return reply.status(201).send({ knowledge: res.rows[0] })
  })

  // PUT /api/training/knowledge/:id
  app.put('/knowledge/:id', auth, async (req, reply) => {
    const { title, content, is_active } = req.body
    const res = await query(
      `UPDATE project_knowledge SET title=COALESCE($1,title), content=COALESCE($2,content),
       is_active=COALESCE($3,is_active), updated_at=NOW() WHERE id=$4 RETURNING *`,
      [title, content, is_active, req.params.id]
    )
    if (!res.rows[0]) return reply.status(404).send({ error: 'Entrée introuvable' })
    return reply.send({ knowledge: res.rows[0] })
  })

  // DELETE /api/training/knowledge/:id
  app.delete('/knowledge/:id', auth, async (req, reply) => {
    await query(`UPDATE project_knowledge SET is_active=FALSE WHERE id=$1`, [req.params.id])
    return reply.send({ message: 'Connaissance désactivée' })
  })
}
