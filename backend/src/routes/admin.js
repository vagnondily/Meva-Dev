import { query } from '../db/client.js'
import bcrypt from 'bcrypt'

export async function adminRoutes(app) {
  // Middleware — Super Admin seulement
  const adminOnly = {
    preHandler: [
      app.authenticate,
      async (req, reply) => {
        if (req.user.role !== 'admin') {
          return reply.status(403).send({ error: 'Accès réservé aux administrateurs' })
        }
      }
    ]
  }

  // ─── UTILISATEURS ─────────────────────────────────────────────

  // GET /api/admin/users
  app.get('/users', adminOnly, async (req, reply) => {
    const result = await query(`
      SELECT u.id, u.email, u.name, u.role, u.is_active, u.last_login, u.created_at,
             u.failed_attempts, u.locked_until,
             (SELECT json_agg(json_build_object('resource', resource, 'action', action, 'granted', granted))
              FROM user_permissions WHERE user_id = u.id) as permissions
      FROM users u ORDER BY u.created_at DESC
    `)
    return reply.send({ users: result.rows })
  })

  // POST /api/admin/users
  app.post('/users', adminOnly, async (req, reply) => {
    const { email, password, name, role = 'analyst' } = req.body
    if (!email || !password || !name) return reply.status(400).send({ error: 'email, password, name requis' })

    const VALID_ROLES = ['admin', 'manager', 'analyst', 'statistician', 'gis_specialist', 'viewer', 'consultant']
    if (!VALID_ROLES.includes(role)) return reply.status(400).send({ error: `Rôle invalide. Options : ${VALID_ROLES.join(', ')}` })

    const hashed = await bcrypt.hash(password, 10)
    try {
      const res = await query(
        `INSERT INTO users (email, password, name, role) VALUES ($1,$2,$3,$4) RETURNING id, email, name, role`,
        [email.toLowerCase().trim(), hashed, name, role]
      )
      await logAudit(req, 'create_user', 'users', res.rows[0].id, { email, role })
      return reply.status(201).send({ user: res.rows[0] })
    } catch (e) {
      if (e.code === '23505') return reply.status(409).send({ error: 'Email déjà utilisé' })
      throw e
    }
  })

  // PUT /api/admin/users/:id
  app.put('/users/:id', adminOnly, async (req, reply) => {
    const { name, role, is_active } = req.body
    const res = await query(
      `UPDATE users SET name=COALESCE($1,name), role=COALESCE($2,role),
       is_active=COALESCE($3,is_active), updated_at=NOW()
       WHERE id=$4 RETURNING id, email, name, role, is_active`,
      [name, role, is_active, req.params.id]
    )
    if (!res.rows[0]) return reply.status(404).send({ error: 'Utilisateur introuvable' })
    await logAudit(req, 'update_user', 'users', req.params.id, req.body)
    return reply.send({ user: res.rows[0] })
  })

  // POST /api/admin/users/:id/reset-password
  app.post('/users/:id/reset-password', adminOnly, async (req, reply) => {
    const { newPassword } = req.body
    if (!newPassword || newPassword.length < 8) return reply.status(400).send({ error: 'Mot de passe trop court (min 8 caractères)' })
    const hashed = await bcrypt.hash(newPassword, 10)
    await query(`UPDATE users SET password=$1, failed_attempts=0, locked_until=NULL WHERE id=$2`, [hashed, req.params.id])
    await logAudit(req, 'reset_password', 'users', req.params.id, {})
    return reply.send({ message: 'Mot de passe réinitialisé' })
  })

  // POST /api/admin/users/:id/unlock
  app.post('/users/:id/unlock', adminOnly, async (req, reply) => {
    await query(`UPDATE users SET failed_attempts=0, locked_until=NULL WHERE id=$1`, [req.params.id])
    await logAudit(req, 'unlock_user', 'users', req.params.id, {})
    return reply.send({ message: 'Compte déverrouillé' })
  })

  // DELETE /api/admin/users/:id
  app.delete('/users/:id', adminOnly, async (req, reply) => {
    if (req.params.id === req.user.id) return reply.status(400).send({ error: 'Vous ne pouvez pas supprimer votre propre compte' })
    await query('DELETE FROM users WHERE id=$1', [req.params.id])
    await logAudit(req, 'delete_user', 'users', req.params.id, {})
    return reply.send({ message: 'Utilisateur supprimé' })
  })

  // ─── PERMISSIONS ──────────────────────────────────────────────

  // PUT /api/admin/users/:id/permissions
  app.put('/users/:id/permissions', adminOnly, async (req, reply) => {
    const { permissions } = req.body // [{ resource, action, granted }]
    for (const p of permissions) {
      await query(`
        INSERT INTO user_permissions (user_id, resource, action, granted, granted_by)
        VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT (user_id, resource, action) DO UPDATE SET granted=$4, granted_by=$5
      `, [req.params.id, p.resource, p.action, p.granted, req.user.id])
    }
    return reply.send({ message: 'Permissions mises à jour' })
  })

  // ─── PARAMÈTRES SYSTÈME ───────────────────────────────────────

  // GET /api/admin/settings
  app.get('/settings', adminOnly, async (req, reply) => {
    const res = await query('SELECT key, value, description, updated_at FROM system_settings ORDER BY key')
    return reply.send({ settings: res.rows })
  })

  // PUT /api/admin/settings
  app.put('/settings', adminOnly, async (req, reply) => {
    const { settings } = req.body // [{ key, value }]
    for (const s of settings) {
      await query(`
        INSERT INTO system_settings (key, value, updated_by, updated_at)
        VALUES ($1,$2,$3,NOW())
        ON CONFLICT (key) DO UPDATE SET value=$2, updated_by=$3, updated_at=NOW()
      `, [s.key, JSON.stringify(s.value), req.user.id])
    }
    await logAudit(req, 'update_settings', 'system_settings', null, { keys: settings.map(s => s.key) })
    return reply.send({ message: 'Paramètres sauvegardés' })
  })

  // ─── AUDIT TRAIL ─────────────────────────────────────────────

  // GET /api/admin/audit
  app.get('/audit', adminOnly, async (req, reply) => {
    const { page = 1, limit = 50, user_id, action } = req.query
    const offset = (page - 1) * limit

    let sql = `SELECT a.*, u.name as user_name FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id WHERE 1=1`
    const params = []
    if (user_id) { params.push(user_id); sql += ` AND a.user_id=$${params.length}` }
    if (action) { params.push(`%${action}%`); sql += ` AND a.action ILIKE $${params.length}` }
    sql += ` ORDER BY a.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`
    params.push(limit, offset)

    const res = await query(sql, params)
    const count = await query('SELECT COUNT(*) FROM audit_logs')
    return reply.send({ logs: res.rows, total: parseInt(count.rows[0].count) })
  })

  // ─── STATS SYSTÈME (monitoring) ──────────────────────────────

  // GET /api/admin/system-stats
  app.get('/system-stats', adminOnly, async (req, reply) => {
    const [users, projects, documents, datasets, conversations, alerts] = await Promise.all([
      query('SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE is_active) as active FROM users'),
      query('SELECT COUNT(*) as total FROM projects'),
      query('SELECT COUNT(*) as total, status, COUNT(*) FILTER (WHERE status=\'indexed\') as indexed FROM documents GROUP BY status'),
      query('SELECT COUNT(*) as total FROM datasets'),
      query('SELECT COUNT(*) as total FROM conversations'),
      query('SELECT COUNT(*) as total FROM alerts WHERE acknowledged=FALSE')
    ])
    return reply.send({
      users: users.rows[0],
      projects: projects.rows[0],
      documents: documents.rows,
      datasets: datasets.rows[0],
      conversations: conversations.rows[0],
      open_alerts: alerts.rows[0]
    })
  })
}

// ─── Helper : écriture dans l'audit trail ─────────────────────
async function logAudit(req, action, resource, resourceId, details) {
  try {
    await query(
      `INSERT INTO audit_logs (user_id, user_email, action, resource, resource_id, details, ip_address)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [req.user.id, req.user.email, action, resource, resourceId, JSON.stringify(details), req.ip]
    )
  } catch {}
}
