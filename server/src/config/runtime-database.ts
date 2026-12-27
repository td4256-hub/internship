import { Pool } from 'pg'
import { readFileSync } from 'node:fs'
import { hasExcessRuntimePrivileges, runtimePrivilegeQuery, type RuntimePrivilege } from './runtime-privileges.js'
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
  const excess = await runtimePool.query<RuntimePrivilege>(runtimePrivilegeQuery)
  if (hasExcessRuntimePrivileges(excess.rows)) throw new Error('Runtime database login has excess application table privileges')
}
export async function closeRuntimeDatabase() { await runtimePool?.end() }
