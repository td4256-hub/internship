import { Pool } from 'pg'
import { readFileSync } from 'node:fs'
import { env } from './env.js'

const connectionUrl = env.DATABASE_URL ? new URL(env.DATABASE_URL) : null
if (connectionUrl) {
  const conflictingOptions = [...connectionUrl.searchParams.keys()].filter((key) => /^ssl|^tls/i.test(key))
  if (conflictingOptions.length) {
    throw new Error(`Remove SSL options from DATABASE_URL (${conflictingOptions.join(', ')}); TLS is configured by the server`)
  }
}

const ca = connectionUrl
  ? readFileSync(new URL('../../certificates/supabase-ca.crt', import.meta.url), 'utf8')
  : undefined

// Supabase transaction pooler URLs are suitable for short-lived application transactions.
export const pool = env.DATABASE_URL
  ? new Pool({ connectionString: env.DATABASE_URL, max: 10, idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000, ssl: { ca, rejectUnauthorized: true } })
  : null

export async function closeDatabase(): Promise<void> {
  if (pool) await pool.end()
}
