import { query } from '../db/client.js'
import bcrypt from 'bcrypt'

export async function authRoutes(app) {
  // POST /api/auth/login
  app.post('/login', async (request, reply) => {
    const { email, password } = request.body

    if (!email || !password) {
      return reply.status(400).send({ error: 'Email et mot de passe requis' })
    }

    const result = await query(
      'SELECT * FROM users WHERE email = $1',
      [email.toLowerCase().trim()]
    )

    const user = result.rows[0]
    if (!user) {
      return reply.status(401).send({ error: 'Identifiants incorrects' })
    }

    const valid = await bcrypt.compare(password, user.password)
    if (!valid) {
      return reply.status(401).send({ error: 'Identifiants incorrects' })
    }

    const token = app.jwt.sign(
      { id: user.id, email: user.email, role: user.role, name: user.name },
      { expiresIn: '24h' }
    )

    return reply.send({
      token,
      user: { id: user.id, email: user.email, name: user.name, role: user.role }
    })
  })

  // POST /api/auth/register
  app.post('/register', {
    preHandler: [app.authenticate]
  }, async (request, reply) => {
    // Seul un admin peut créer des utilisateurs
    if (request.user.role !== 'admin') {
      return reply.status(403).send({ error: 'Accès refusé' })
    }

    const { email, password, name, role = 'analyst' } = request.body

    if (!email || !password || !name) {
      return reply.status(400).send({ error: 'Champs requis manquants' })
    }

    const hashed = await bcrypt.hash(password, 10)

    try {
      const result = await query(
        'INSERT INTO users (email, password, name, role) VALUES ($1, $2, $3, $4) RETURNING id, email, name, role',
        [email.toLowerCase().trim(), hashed, name, role]
      )
      return reply.status(201).send({ user: result.rows[0] })
    } catch (err) {
      if (err.code === '23505') {
        return reply.status(409).send({ error: 'Email déjà utilisé' })
      }
      throw err
    }
  })

  // GET /api/auth/me
  app.get('/me', { preHandler: [app.authenticate] }, async (request, reply) => {
    const result = await query(
      'SELECT id, email, name, role, created_at FROM users WHERE id = $1',
      [request.user.id]
    )
    if (!result.rows[0]) {
      return reply.status(404).send({ error: 'Utilisateur introuvable' })
    }
    return reply.send({ user: result.rows[0] })
  })

  // PUT /api/auth/password
  app.put('/password', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { currentPassword, newPassword } = request.body

    const result = await query('SELECT * FROM users WHERE id = $1', [request.user.id])
    const user = result.rows[0]

    const valid = await bcrypt.compare(currentPassword, user.password)
    if (!valid) {
      return reply.status(401).send({ error: 'Mot de passe actuel incorrect' })
    }

    const hashed = await bcrypt.hash(newPassword, 10)
    await query('UPDATE users SET password = $1 WHERE id = $2', [hashed, request.user.id])

    return reply.send({ message: 'Mot de passe mis à jour' })
  })
}
