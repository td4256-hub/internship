// Maintenance review only. No sessions, identities or business records are changed.
import { pool, closeDatabase } from '../src/config/migration-database.js'
import { runtimePool, validateRuntimeDatabase, closeRuntimeDatabase } from '../src/config/runtime-database.js'
import { authDependencies } from '../src/auth/dependencies.js'
try {
  await validateRuntimeDatabase()
  console.log('Restricted runtime startup privilege validation: passed')
  if (!runtimePool || !pool) throw Error('Configured runtime and maintenance access required')
  const owners = await runtimePool.query("SELECT u.user_id FROM public.users u JOIN public.roles r USING(role_id) WHERE u.is_active AND r.role_name='business_owner'")
  for (const row of owners.rows) {
    const user = await authDependencies.findUser(row.user_id,null)
    console.log(JSON.stringify({activeOwnerLookup:Boolean(user),role:user?.role,authPermissions:user?.permissions.filter(p=>p.startsWith('users.'))}))
  }
  console.log('Invalid bearer rejected by live Supabase Auth:', await authDependencies.verify('invalid-integration-review-token') === null)
  const client = await pool.connect()
  try {
    await client.query('BEGIN READ ONLY')
    const preflight = await client.query("SELECT count(*)::int AS issued_without_valid_number FROM public.invoices WHERE invoice_status='issued' AND nullif(btrim(invoice_number),'') IS NULL")
    console.log('013 preflight:',JSON.stringify(preflight.rows[0]))
  } finally {await client.query('ROLLBACK');client.release()}
} catch {
  console.error('Read-only auth/sales verification failed; inspect configuration without logging secrets')
  process.exitCode=1
} finally {await closeRuntimeDatabase();await closeDatabase()}
