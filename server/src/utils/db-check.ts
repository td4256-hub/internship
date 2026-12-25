import { pool } from '../config/migration-database.js'
import { closeDatabase } from '../config/migration-database.js'

if (!pool) {
  console.error('DATABASE_URL is required. Copy server/.env.example to server/.env and add the Supabase transaction pooler URL.')
  process.exitCode = 1
} else {
  try {
    const result = await pool.query('SELECT 1 AS connected')
    console.log(result.rows[0]?.connected === 1 ? 'Database connected' : 'Unexpected database response')
  } catch (error) {
    console.error('Database connection failed:', error)
    process.exitCode = 1
  } finally {
    await closeDatabase()
  }
}
