import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import type { Pool, PoolClient } from 'pg'

export const migrationsDirectory = fileURLToPath(new URL('../../database/migrations/', import.meta.url))
const advisoryLockKey = '72681845517703'
const historyTable = 'vhir_migrations.history'

export interface Migration { name: string; sql: string; checksum: string }
export interface AppliedMigration { name: string; checksum: string }

export async function loadMigrations(directory = migrationsDirectory): Promise<Migration[]> {
  const names = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort()
  if (names.length === 0) throw new Error('No migrations found')
  const migrations: Migration[] = []
  for (const [index, name] of names.entries()) {
    if (!/^\d{3}_[a-z0-9_]+\.sql$/.test(name) || Number(name.slice(0, 3)) !== index + 1) {
      throw new Error(`Migration order must be contiguous, starting at 001: ${name}`)
    }
    const sql = await readFile(join(directory, name), 'utf8')
    if (!sql.trim()) throw new Error(`Empty migration: ${name}`)
    migrations.push({ name, sql, checksum: createHash('sha256').update(sql).digest('hex') })
  }
  return migrations
}

export function inspectHistory(migrations: Migration[], applied: AppliedMigration[]): { pending: Migration[]; applied: AppliedMigration[] } {
  const known = new Map(migrations.map((migration) => [migration.name, migration]))
  for (const row of applied) {
    const migration = known.get(row.name)
    if (!migration) throw new Error(`Unknown applied migration: ${row.name}`)
    if (migration.checksum !== row.checksum) throw new Error(`Checksum mismatch: ${row.name}`)
  }
  const appliedNames = new Set(applied.map((row) => row.name))
  const pending = migrations.filter((migration) => !appliedNames.has(migration.name))
  if (pending.some((migration) => appliedNames.has(migrations[migrations.indexOf(migration) + 1]?.name))) {
    throw new Error('Applied migrations have a gap')
  }
  return { pending, applied }
}

async function readHistory(client: PoolClient): Promise<AppliedMigration[]> {
  const exists = await client.query<{ exists: string | null }>(`SELECT to_regclass('${historyTable}')::text AS exists`)
  if (!exists.rows[0]?.exists) return []
  const result = await client.query<AppliedMigration>(`SELECT name, checksum FROM ${historyTable} ORDER BY name`)
  return result.rows
}

export async function migrationStatus(pool: Pool, migrations: Migration[]) {
  const client = await pool.connect()
  try { return inspectHistory(migrations, await readHistory(client)) }
  finally { client.release() }
}

export async function applyMigrations(pool: Pool, migrations: Migration[]): Promise<string[]> {
  const appliedNow: string[] = []
  for (const migration of migrations) {
    const client = await pool.connect()
    let releaseWithError = false
    let commitAttempted = false
    let appliedThis = false
    try {
      await client.query('BEGIN')
      // Transaction-scoped lock works with Supabase transaction pooling.
      await client.query(`SELECT pg_advisory_xact_lock(${advisoryLockKey})`)
      const history = inspectHistory(migrations, await readHistory(client))
      if (history.pending.some((item) => item.name === migration.name)) {
        if (history.pending[0]?.name !== migration.name) throw new Error(`Migration order violation: ${migration.name}`)
        await client.query('CREATE SCHEMA IF NOT EXISTS vhir_migrations')
        await client.query(`CREATE TABLE IF NOT EXISTS ${historyTable} (
          name text PRIMARY KEY, checksum char(64) NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
        )`)
        await client.query('REVOKE ALL ON SCHEMA vhir_migrations FROM PUBLIC, anon, authenticated, service_role')
        await client.query(`REVOKE ALL ON TABLE ${historyTable} FROM PUBLIC, anon, authenticated, service_role`)
        await client.query(migration.sql)
        await client.query(`INSERT INTO ${historyTable}(name, checksum) VALUES ($1, $2)`, [migration.name, migration.checksum])
        appliedThis = true
      }
      commitAttempted = true
      await client.query('COMMIT')
      if (appliedThis) appliedNow.push(migration.name)
    } catch (error) {
      if (!commitAttempted) {
        try { await client.query('ROLLBACK') }
        catch { releaseWithError = true }
        throw error
      }
      // COMMIT may have succeeded before the connection dropped. The same
      // transaction lock waits for the prior outcome before inspecting history.
      releaseWithError = true
      client.release(true)
      try {
        const confirmed = await reconcileCommit(pool, migrations, migration.name)
        if (confirmed) {
          if (appliedThis) appliedNow.push(migration.name)
          continue
        }
      } catch {
        throw new Error(`Commit outcome is unknown for ${migration.name}; inspect migration status before retrying`, { cause: error })
      }
      throw new Error(`Commit did not record ${migration.name}; rerun migrations safely`, { cause: error })
    } finally {
      if (!commitAttempted || !releaseWithError) client.release(releaseWithError)
    }
  }
  return appliedNow
}

async function reconcileCommit(pool: Pool, migrations: Migration[], name: string): Promise<boolean> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(`SELECT pg_advisory_xact_lock(${advisoryLockKey})`)
    const history = inspectHistory(migrations, await readHistory(client))
    await client.query('COMMIT')
    return !history.pending.some((migration) => migration.name === name)
  } catch (error) {
    try { await client.query('ROLLBACK') } catch { /* connection may be gone */ }
    throw error
  } finally { client.release() }
}
