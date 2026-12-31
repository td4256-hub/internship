// Explicitly local-only harness. No hosted environment variables or Auth identities.
import { Pool } from 'pg'
import { applyMigrations, loadMigrations, migrationStatus } from '../src/utils/migrations.js'
const pool = new Pool({host:'127.0.0.1',port:55434,user:'postgres',database:'postgres'})
try {
  const existing = await pool.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname IN ('public','auth')")
  if (existing.rows[0].n) throw new Error('Isolated migration bootstrap requires an empty local database; it never resets existing data')
  await pool.query(`CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$`)
  const migrations = await loadMigrations()
  console.log('Isolated applied:', await applyMigrations(pool,migrations))
  console.log('Isolated replay:',await applyMigrations(pool,migrations))
  console.log('Isolated status:',(await migrationStatus(pool,migrations)).applied.length)
  await pool.query('CREATE ROLE sales_isolated LOGIN NOBYPASSRLS; GRANT vhir_runtime TO sales_isolated')
} finally {await pool.end()}
