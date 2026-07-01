import { test } from 'node:test'
import assert from 'node:assert'
import pg from 'pg'

const { Pool } = pg

test('connexion à PostgreSQL et schéma initialisé', async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL })
  const client = await pool.connect()

  const result = await client.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public'
  `)
  const tables = result.rows.map(r => r.table_name)

  assert.ok(tables.includes('users'), 'la table users doit exister')
  assert.ok(tables.includes('projects'), 'la table projects doit exister')
  assert.ok(tables.includes('document_chunks'), 'la table document_chunks doit exister')
  assert.ok(tables.includes('alerts'), 'la table alerts doit exister')

  client.release()
  await pool.end()
})

test('extension pgvector active', async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL })
  const client = await pool.connect()

  const result = await client.query(`SELECT extname FROM pg_extension WHERE extname = 'vector'`)
  assert.strictEqual(result.rows.length, 1, 'pgvector doit être installé')

  client.release()
  await pool.end()
})
