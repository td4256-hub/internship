import console from 'node:console'
import process from 'node:process'
// Run from server with node --import tsx scripts/sales-review.js.
// This maintenance-only report never lists customer records, users or connection strings.
import { pool, closeDatabase } from '../src/config/migration-database.js'
const tables = [
  'customers',
  'products',
  'categories',
  'invoices',
  'invoice_items',
  'approval_history',
  'users',
  'roles',
  'permissions',
  'role_permissions',
]
async function review(db) {
  await db.query('BEGIN READ ONLY')
  try {
    const report = async (title, sql, args = []) => {
      const { rows } = await db.query(sql, args)
      console.log(title)
      console.table(rows)
    }
    await report(
      'Columns and nullability',
      `SELECT table_name,column_name,data_type,numeric_precision,numeric_scale,is_nullable,is_generated FROM information_schema.columns WHERE table_schema='public' AND table_name=ANY($1::text[]) ORDER BY table_name,ordinal_position`,
      [tables],
    )
    await report(
      'Constraints including status checks and foreign keys',
      `SELECT conrelid::regclass AS relation,conname,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE connamespace='public'::regnamespace AND conrelid IN (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace AND relname=ANY($1::text[])) ORDER BY 1,2`,
      [tables],
    )
    await report(
      'Indexes',
      `SELECT tablename,indexdef FROM pg_indexes WHERE schemaname='public' AND tablename=ANY($1::text[]) ORDER BY tablename,indexname`,
      [tables],
    )
    await report(
      'Runtime role grants and RLS',
      `SELECT relname,relrowsecurity,op,has_table_privilege('vhir_runtime',oid,op) AS table_grant,has_any_column_privilege('vhir_runtime',oid,op) AS column_grant FROM pg_class CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE']) AS ops(op) WHERE relnamespace='public'::regnamespace AND relname=ANY($1::text[]) ORDER BY relname,op`,
      [tables],
    )
    await report(
      'Line replacement',
      "SELECT has_table_privilege('vhir_runtime','public.invoice_items','DELETE') AS can_delete_lines",
    )
    await report(
      'Policy inventory',
      `SELECT tablename,policyname,cmd,roles FROM pg_policies WHERE schemaname='public' AND tablename=ANY($1::text[]) ORDER BY tablename,policyname`,
      [tables],
    )
    await report(
      'Role permissions',
      `SELECT r.role_name,p.permission_name FROM public.roles r LEFT JOIN public.role_permissions rp USING(role_id) LEFT JOIN public.permissions p USING(permission_id) ORDER BY 1,2`,
    )
    await report(
      'Migration history',
      'SELECT name FROM vhir_migrations.history ORDER BY name',
    )
  } finally {
    await db.query('ROLLBACK')
  }
}
if (!pool) {
  console.error('DATABASE_URL required for authorized read-only verification')
  process.exitCode = 1
} else {
  let client
  try {
    client = await pool.connect()
    await review(client)
  } catch {
    console.error(
      'Could not complete the sales review. Check approved maintenance access and schema.',
    )
    process.exitCode = 1
  } finally {
    client?.release()
    await closeDatabase()
  }
}
