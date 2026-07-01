import bcrypt from 'bcrypt'
import { query } from './client.js'

export async function seedDefaultAdmin() {
  const existing = await query('SELECT id FROM users WHERE email = $1', ['admin@meva.local'])
  if (existing.rows.length > 0) return

  const hashed = await bcrypt.hash('Admin2026!', 10)
  await query(
    `INSERT INTO users (email, password, name, role, is_active) VALUES ($1, $2, $3, $4, true)`,
    ['admin@meva.local', hashed, 'Super Administrateur', 'admin']
  )
  console.log('✅ Admin par défaut créé — admin@meva.local / Admin2026!')
}
