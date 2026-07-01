import pg from 'pg'
const { Pool } = pg

let pool

export const initDB = async () => {
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 20,
    min: 4,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    statement_timeout: 30000,
    query_timeout: 30000
  })

  const client = await pool.connect()
  await client.query('SELECT 1')
  client.release()
  console.log('✅ PostgreSQL connecté (pool: 4-20 connexions)')
  return pool
}

export const query = async (text, params) => {
  const client = await pool.connect()
  try {
    const result = await client.query(text, params)
    return result
  } finally {
    client.release()
  }
}

export const getPool = () => pool
