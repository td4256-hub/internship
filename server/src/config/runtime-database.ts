import { Pool } from 'pg'
import { readFileSync } from 'node:fs'
import { env } from './env.js'

const url = env.RUNTIME_DATABASE_URL ? new URL(env.RUNTIME_DATABASE_URL) : null
if (env.RUNTIME_DATABASE_URL && env.RUNTIME_DATABASE_URL === env.DATABASE_URL) throw new Error('Runtime and maintenance database URLs must differ')
if (url && [...url.searchParams.keys()].some(key => /^ssl|^tls/i.test(key))) {
  throw new Error('Remove SSL options from RUNTIME_DATABASE_URL; verified TLS is configured by the server')
}
const ca = url ? readFileSync(new URL('../../certificates/supabase-ca.crt', import.meta.url), 'utf8') : undefined
export const runtimePool = url ? new Pool({ connectionString: env.RUNTIME_DATABASE_URL, max: 10, idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000, ssl: { ca, rejectUnauthorized: true } }) : null
export async function validateRuntimeDatabase() {
  if (!runtimePool) return
  const result = await runtimePool.query(`SELECT pg_has_role(current_user, 'vhir_runtime', 'member') AS member,
    rolbypassrls, rolsuper, rolcanlogin FROM pg_roles WHERE rolname = current_user`)
  const row = result.rows[0]
  if (!row?.member || row.rolbypassrls || row.rolsuper || !row.rolcanlogin) throw new Error('Runtime database login lacks restricted vhir_runtime membership')
  const excess = await runtimePool.query(`SELECT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'v') AND (
      c.relowner = current_user::regrole OR
      (c.relname NOT IN ('users', 'roles', 'permissions', 'role_permissions')
        AND has_table_privilege(current_user, c.oid, 'SELECT,INSERT,UPDATE,DELETE'))
    )) AS excess`)
  if (excess.rows[0]?.excess) throw new Error('Runtime database login has excess application table privileges')
}
export async function closeRuntimeDatabase() { await runtimePool?.end() }
