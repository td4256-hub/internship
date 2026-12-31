// Maintenance-only, read-only target guard for the exact authorized rollout.
import { readFileSync } from 'node:fs'
import { parse } from 'dotenv'
import { env } from '../src/config/env.js'
import { pool, closeDatabase } from '../src/config/migration-database.js'
import { runtimePool, validateRuntimeDatabase, closeRuntimeDatabase } from '../src/config/runtime-database.js'
import { loadMigrations, migrationStatus } from '../src/utils/migrations.js'
const approved = new Map([
  ['013_sales_drafts.sql','ce7f012ce2ae75e0a9853f3dcea490bf3533b71e647c1969f43a091f5ed9dc84'],
  ['014_sales_runtime.sql','3d17da056a3b27e3a815a15b0a6d28ca9b2f1cd5db5b249cb529dea6acc27aec'],
])
try {
  if (!pool || !runtimePool || !env.SUPABASE_URL || !env.DATABASE_URL || !env.RUNTIME_DATABASE_URL) throw Error('Existing configuration incomplete')
  const api = new URL(env.SUPABASE_URL)
  const project = api.hostname.split('.')[0]
  if (project !== 'ceqdkgsmdenpawrgttpk' || api.protocol !== 'https:' || api.hostname !== project+'.supabase.co') throw Error('Unexpected hosted API target')
  const clientPath = process.env.SALES_REVIEW_CLIENT_ENV
  if (!clientPath) throw Error('Client environment path required for independent target comparison')
  const client = parse(readFileSync(clientPath))
  if (client.VITE_SUPABASE_URL?.replace(/\/$/,'') !== env.SUPABASE_URL.replace(/\/$/,'')) throw Error('Client/server project mismatch')
  if (client.VITE_SUPABASE_PUBLISHABLE_KEY !== env.SUPABASE_PUBLISHABLE_KEY) throw Error('Client/server publishable key mismatch')
  const maintenance = new URL(env.DATABASE_URL), runtime = new URL(env.RUNTIME_DATABASE_URL)
  for (const url of [maintenance,runtime]) {
    if (!decodeURIComponent(url.username).endsWith('.'+project) || url.port !== '6543' || !url.hostname.endsWith('.pooler.supabase.com') || url.pathname !== '/postgres') throw Error('Pooler target mismatch')
  }
  if (maintenance.hostname !== runtime.hostname || maintenance.username === runtime.username) throw Error('Runtime/maintenance isolation mismatch')
  const migrations = await loadMigrations()
  if (migrations.length !== 14) throw Error('Unexpected local migration set')
  for (const [name,checksum] of approved) if (migrations.find(item=>item.name===name)?.checksum !== checksum) throw Error('Authorized migration hash mismatch')
  const history = await migrationStatus(pool,migrations)
  const postApply = process.argv.includes('--post-apply')
  if (history.applied.length !== (postApply?14:12) || history.pending.map(item=>item.name).join(',') !== (postApply?'':[...approved.keys()].join(','))) throw Error('Unexpected migration history or pending set')
  await validateRuntimeDatabase()
  const maintenanceClient = await pool.connect()
  try {
    await maintenanceClient.query('BEGIN READ ONLY')
    const identity = await maintenanceClient.query("SELECT current_database() AS database,current_setting('server_version_num')::int AS version")
    const runtimeIdentity = await runtimePool.query('SELECT current_database() AS database')
    if (identity.rows[0].database !== 'postgres' || runtimeIdentity.rows[0].database !== 'postgres') throw Error('Unexpected database')
    const invalid = await maintenanceClient.query("SELECT count(*)::int AS n FROM public.invoices WHERE invoice_status='issued' AND nullif(btrim(invoice_number),'') IS NULL")
    if (invalid.rows[0].n !== 0) throw Error('Issued invoices violate proposed number constraint')
    const counts = await maintenanceClient.query("SELECT count(*)::int AS tables,count(*) FILTER(WHERE NOT relrowsecurity)::int AS missing_rls FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r'")
    if (counts.rows[0].tables !== 24 || counts.rows[0].missing_rls !== 0) throw Error('Table/RLS preflight mismatch')
    const appliedReviewed = postApply ? (await maintenanceClient.query('SELECT name,checksum,applied_at FROM vhir_migrations.history WHERE name=ANY($1::text[]) ORDER BY name',[[...approved.keys()]])).rows : undefined
    console.log(JSON.stringify({appliedReviewed,projectRef:project,clientServerPoolerMatch:true,database:'postgres',transactionPoolerPort:6543,serverVersionNumber:identity.rows[0].version,applied:history.applied.length,pending:history.pending.map(item=>item.name),authorizedChecksumsMatch:true,issuedWithoutValidNumber:0,rlsTables:24,restrictedRuntimeValidated:true,verifiedTLS:true,mode:postApply?'post-apply':'preflight'}))
  } finally {await maintenanceClient.query('ROLLBACK');maintenanceClient.release()}
} catch (error) {
  // All thrown messages here are fixed strings; pg connection errors are masked.
  console.error(error instanceof Error && ['Existing configuration incomplete','Unexpected hosted API target','Client environment path required for independent target comparison','Client/server project mismatch','Client/server publishable key mismatch','Pooler target mismatch','Runtime/maintenance isolation mismatch','Unexpected local migration set','Authorized migration hash mismatch','Unexpected migration history or pending set','Unexpected database','Issued invoices violate proposed number constraint','Table/RLS preflight mismatch'].includes(error.message) ? error.message : 'Hosted preflight failed; inspect access without logging secrets')
  process.exitCode=1
} finally {await closeDatabase();await closeRuntimeDatabase()}
