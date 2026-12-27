// Maintenance-only comparison of catalog definitions; no application records.
import { Pool } from 'pg'
import { loadMigrations } from '../src/utils/migrations.js'
import { pool, closeDatabase } from '../src/config/migration-database.js'
const local = new Pool({host:'127.0.0.1',port:55434,user:'postgres',database:'postgres'})
async function snapshot(db: Pool, functions: string[]) {
  const client=await db.connect()
  try {
    await client.query('BEGIN READ ONLY')
    await client.query("SET LOCAL search_path = public, pg_catalog")
    const queries={
      columns:"SELECT table_name,column_name,ordinal_position,data_type,udt_name,is_nullable,column_default,is_generated,generation_expression,numeric_precision,numeric_scale FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,ordinal_position",
      constraints:"SELECT conrelid::regclass::text AS relation,conname,contype,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE connamespace='public'::regnamespace ORDER BY 1,2",
      indexes:"SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY tablename,indexname",
      policies:"SELECT tablename,policyname,permissive,roles::text[],cmd,qual,with_check FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname",
      triggers:"SELECT tgrelid::regclass::text AS relation,tgname,pg_get_triggerdef(oid) AS definition,tgenabled FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace) ORDER BY 1,2",
    }
    const result:Record<string,unknown[]>={}
    for (const [name,sql] of Object.entries(queries)) result[name]=(await client.query(sql)).rows
    result.functions=(await client.query("SELECT proname,pg_get_functiondef(oid) AS definition,prosecdef,proconfig FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=ANY($1::text[]) ORDER BY proname",[functions])).rows
    return result
  } finally {await client.query('ROLLBACK');client.release()}
}
try {
  if (!pool) throw Error('Maintenance configuration required')
  const migrations=await loadMigrations()
  const functions=[...new Set(migrations.flatMap(m=>[...m.sql.matchAll(/CREATE (?:OR REPLACE )?FUNCTION public\.([a-z_]+)/g)].map(match=>match[1])))]
  const expected=await snapshot(local,functions)
  const actual=await snapshot(pool,functions)
  const different=Object.keys(expected).filter(name=>JSON.stringify(expected[name])!==JSON.stringify(actual[name]))
  if (different.length) throw Error('Catalog definitions differ in '+different.join(', '))
  console.log(JSON.stringify({hostedMatchesIsolatedDefinitions:true,counts:Object.fromEntries(Object.entries(actual).map(([name,rows])=>[name,rows.length]))}))
} catch(error) {
  console.error(error instanceof Error && error.message.startsWith('Catalog definitions differ in ') ? error.message : 'Catalog comparison failed; no credentials or rows are logged')
  process.exitCode=1
} finally {await local.end();await closeDatabase()}
