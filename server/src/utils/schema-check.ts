import type { Pool } from 'pg'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { runtimeGrants, runtimePrivilegeQuery, hasExcessRuntimePrivileges, type RuntimePrivilege } from '../config/runtime-privileges.js'
import { pool, closeDatabase } from '../config/migration-database.js'
import { loadMigrations, migrationStatus } from './migrations.js'

const tables = [
  'users','roles','permissions','role_permissions','customers','suppliers','products','categories','warehouses',
  'invoices','invoice_items','payments','purchase_orders','purchase_order_items','goods_receipts','goods_receipt_items',
  'supplier_invoices','supplier_payments','draft_inventory','inventory_balances','stock_movements',
  'approval_history','audit_logs','notifications',
]

export async function checkSchema(pool: Pool) {
  const migrations = await loadMigrations()
  const history = await migrationStatus(pool, migrations)
  if (history.pending.length || history.applied.length !== migrations.length) throw new Error('Migration history incomplete')
  const actual = await pool.query<{ relname: string; relrowsecurity: boolean }>(`
    SELECT c.relname, c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY c.relname`)
  const actualNames = actual.rows.map((row) => row.relname)
  if (JSON.stringify(actualNames) !== JSON.stringify([...tables].sort())) throw new Error('Application table inventory differs from expected 24')
  if (actual.rows.some((row) => !row.relrowsecurity)) throw new Error('RLS disabled on an application table')
  const policies = await pool.query<{ tablename: string; policyname: string; roles: string[] }>(`
    SELECT tablename, policyname, roles::text[] AS roles FROM pg_policies WHERE schemaname = 'public' ORDER BY policyname`)
  const salesApplied = history.applied.some(item => item.name === '014_sales_runtime.sql')
  const financeApplied = history.applied.some(item => item.name === '015_finance_runtime.sql')
  const paymentHardeningApplied = history.applied.some(item => item.name === '016_finance_payment_hardening.sql')
  const draftsApplied = history.applied.some(item => item.name === '013_sales_drafts.sql')
  const expectedPolicies = ['draft_inventory_delete','draft_inventory_insert','draft_inventory_read','draft_inventory_update','inventory_balances_read',
    'runtime_users_select','runtime_users_insert','runtime_users_update','runtime_roles_select','runtime_permissions_select','runtime_role_permissions_select']
  if (salesApplied) expectedPolicies.push('sales_customers_select','sales_customers_insert','sales_customers_update','sales_categories_select','sales_products_select','sales_invoices_select','sales_invoices_insert','sales_invoices_update','sales_items_select','sales_items_insert','sales_items_delete','sales_history_select','sales_history_insert')
  if (financeApplied) expectedPolicies.push('finance_payments_select','finance_payments_insert')
  if (financeApplied && !paymentHardeningApplied) expectedPolicies.push('finance_invoice_payment_status_update')
  if (JSON.stringify(policies.rows.map((row) => row.policyname).sort()) !== JSON.stringify(expectedPolicies.sort())) throw new Error('Unexpected RLS policies')
  if (policies.rows.some((row) => row.roles.some((role) => role !== ((row.policyname.startsWith('runtime_') || row.policyname.startsWith('sales_') || row.policyname.startsWith('finance_')) ? 'vhir_runtime' : 'authenticated')))) throw new Error('Unexpected policy role')
  for (const table of tables) {
    for (const role of ['anon','service_role']) {
      const rights = await pool.query<{ allowed: boolean }>('SELECT has_table_privilege($1, $2, $3) AS allowed', [role, `public.${table}`, 'SELECT,INSERT,UPDATE,DELETE'])
      if (rights.rows[0].allowed) throw new Error(`${role} has unexpected table access: ${table}`)
    }
    const runtimeRights = await pool.query<{ select: boolean; insert: boolean; update: boolean; delete: boolean }>(
      'SELECT has_table_privilege($1,$2,$3) AS select, has_any_column_privilege($1,$2,$4) AS insert, has_any_column_privilege($1,$2,$5) AS update, has_table_privilege($1,$2,$6) AS delete',
      ['vhir_runtime', `public.${table}`, 'SELECT', 'INSERT', 'UPDATE', 'DELETE'])
    const rights = runtimeRights.rows[0]
    const authTable = ['users','roles','permissions','role_permissions'].includes(table)
    const expected = authTable || (salesApplied && !['payments','invoice_outstanding'].includes(table)) || (financeApplied && ['payments','invoice_outstanding'].includes(table)) ? runtimeGrants[table] : undefined
    if (rights.select !== Boolean(expected?.select) || rights.insert !== Boolean(expected?.insert?.length) || rights.update !== Boolean(expected?.update?.length) || rights.delete !== Boolean(expected?.delete)) throw new Error(`Unexpected runtime grants: ${table}`)
    if (table !== 'draft_inventory' && table !== 'inventory_balances') {
      const rights = await pool.query<{ allowed: boolean }>('SELECT has_table_privilege($1, $2, $3) AS allowed', ['authenticated', `public.${table}`, 'SELECT,INSERT,UPDATE,DELETE'])
      if (rights.rows[0].allowed) throw new Error(`authenticated has unexpected access: ${table}`)
    }
  }
  const privilegeInventory = await pool.query<RuntimePrivilege>(runtimePrivilegeQuery.replaceAll('current_user', "'vhir_runtime'"))
  if (hasExcessRuntimePrivileges(privilegeInventory.rows)) throw new Error('Unexpected runtime column privileges')
  const runtime = await pool.query<{ rolcanlogin: boolean; rolbypassrls: boolean }>("SELECT rolcanlogin, rolbypassrls FROM pg_roles WHERE rolname = 'vhir_runtime'")
  if (runtime.rows.length !== 1 || runtime.rows[0].rolcanlogin || runtime.rows[0].rolbypassrls) throw new Error('Runtime role is not restricted')
  const authFk = await pool.query<{ n: number }>(`
    SELECT count(*)::int AS n FROM pg_constraint c
    WHERE c.conrelid = 'public.users'::regclass AND c.confrelid = 'auth.users'::regclass AND c.contype = 'f'`)
  if (authFk.rows[0].n !== 1) throw new Error('Application identity FK to auth.users missing')
  const constraints = await pool.query<{ kind: string; n: number }>(`
    SELECT contype AS kind, count(*)::int AS n FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = 'public' GROUP BY contype`)
  const indexes = await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM pg_indexes WHERE schemaname = 'public'")
  const constraintCounts = Object.fromEntries(constraints.rows.map((row) => [row.kind, row.n]))
  if (constraintCounts.f !== 46 || constraintCounts.c !== 52 + (draftsApplied ? 6 : 0) + (salesApplied ? 1 : 0) || constraintCounts.u !== 16 || constraintCounts.p !== 24) {
    throw new Error('Constraint inventory differs from applied migration design')
  }
  if (indexes.rows[0].n !== 67) throw new Error('Index count differs from applied migration design')
  const explicitIndexes = migrations.flatMap((migration) => [...migration.sql.matchAll(/CREATE (?:UNIQUE )?INDEX ([a-z_]+) ON public\./g)].map((match) => match[1]))
  const liveIndexes = await pool.query<{ indexname: string }>("SELECT indexname FROM pg_indexes WHERE schemaname='public'")
  const liveIndexNames = new Set(liveIndexes.rows.map((row) => row.indexname))
  if (explicitIndexes.some((name) => !liveIndexNames.has(name))) throw new Error('An explicit migration index is missing')
  const compositeFks = await pool.query<{ source: string; target: string; columns: number }>(`
    SELECT conrelid::regclass::text AS source, confrelid::regclass::text AS target, array_length(conkey,1) AS columns
    FROM pg_constraint WHERE contype='f' AND conrelid IN ('public.goods_receipt_items'::regclass,'public.supplier_invoices'::regclass)`)
  for (const [source, target] of [
    ['goods_receipt_items','goods_receipts'], ['goods_receipt_items','purchase_order_items'], ['supplier_invoices','purchase_orders'],
  ]) {
    if (!compositeFks.rows.some((row) => row.source.endsWith(source) && row.target.endsWith(target) && row.columns === 2)) {
      throw new Error(`Composite relationship missing: ${source} to ${target}`)
    }
  }
  console.log(JSON.stringify({ tables: actual.rows.length, migrations: history.applied.length, policies: policies.rows.length, constraints: constraintCounts, indexes: indexes.rows[0].n, explicitIndexes: explicitIndexes.length, authIdentityFk: true, restrictedRuntimeRole: true }))
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    if (!pool) throw new Error('DATABASE_URL is required')
    await checkSchema(pool)
  } finally {await closeDatabase()}
}
