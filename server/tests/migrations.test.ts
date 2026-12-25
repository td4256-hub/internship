import { describe, expect, it } from 'vitest'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyMigrations, inspectHistory, loadMigrations, type Migration } from '../src/utils/migrations.js'

const migrations: Migration[] = [
  { name: '001_one.sql', sql: 'SELECT 1', checksum: 'a' },
  { name: '002_two.sql', sql: 'SELECT 2', checksum: 'b' },
]

describe('migration safeguards', () => {
  it('loads ordered files and deterministic checksums', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vhir-migrations-'))
    try {
      await writeFile(join(dir, '001_one.sql'), 'SELECT 1;')
      await writeFile(join(dir, '002_two.sql'), 'SELECT 2;')
      const result = await loadMigrations(dir)
      expect(result).toHaveLength(2)
      expect(result[0].checksum).toMatch(/^[a-f0-9]{64}$/)
      expect(result[0].checksum).toBe((await loadMigrations(dir))[0].checksum)
    } finally { await rm(dir, { recursive: true, force: true }) }
  })
  it('rejects order gaps and changed history', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vhir-migrations-'))
    try {
      await writeFile(join(dir, '002_two.sql'), 'SELECT 2;')
      await expect(loadMigrations(dir)).rejects.toThrow('contiguous')
    } finally { await rm(dir, { recursive: true, force: true }) }
    expect(() => inspectHistory(migrations, [{ name: '001_one.sql', checksum: 'changed' }])).toThrow('Checksum mismatch')
    expect(() => inspectHistory(migrations, [{ name: '002_two.sql', checksum: 'b' }])).toThrow('gap')
  })
  it('runs each migration with a transaction-scoped lock and records history', async () => {
    const statements: string[] = []
    const applied: { name: string; checksum: string }[] = []
    const client = {
      query: async (sql: string, params?: string[]) => {
        statements.push(sql)
        if (sql.includes('to_regclass')) return { rows: [{ exists: applied.length ? 'vhir_migrations.history' : null }] }
        if (sql.startsWith('SELECT name')) return { rows: [...applied] }
        if (sql.startsWith('INSERT INTO vhir_migrations.history')) applied.push({ name: params![0], checksum: params![1] })
        return { rows: [] }
      },
      release: () => undefined,
    }
    const pool = { connect: async () => client }
    expect(await applyMigrations(pool as never, migrations)).toEqual(['001_one.sql', '002_two.sql'])
    expect(statements.filter((sql) => sql === 'BEGIN')).toHaveLength(2)
    expect(statements.filter((sql) => sql.includes('pg_advisory_xact_lock'))).toHaveLength(2)
    expect(statements.filter((sql) => sql === 'COMMIT')).toHaveLength(2)
    expect(await applyMigrations(pool as never, migrations)).toEqual([])
  })
  it('rolls back a failed migration and releases its client', async () => {
    const statements: string[] = []
    let released = false
    const client = {
      query: async (sql: string) => {
        statements.push(sql)
        if (sql.includes('to_regclass')) return { rows: [{ exists: null }] }
        if (sql === 'SELECT 1') throw new Error('SQL failed')
        return { rows: [] }
      },
      release: () => { released = true },
    }
    await expect(applyMigrations({ connect: async () => client } as never, [migrations[0]])).rejects.toThrow('SQL failed')
    expect(statements).toContain('ROLLBACK')
    expect(released).toBe(true)
  })
  it('reconciles a lost COMMIT response under the transaction lock', async () => {
    const calls: string[] = []
    let committed = false
    let releasedBroken = false
    let connection = 0
    const pool = {
      connect: async () => {
        const number = ++connection
        return {
          query: async (sql: string) => {
            calls.push(sql)
            if (sql.includes('to_regclass')) return { rows: [{ exists: committed ? 'vhir_migrations.history' : null }] }
            if (sql.startsWith('SELECT name')) return { rows: [{ name: migrations[0].name, checksum: migrations[0].checksum }] }
            if (sql === 'COMMIT' && number === 1) { committed = true; throw new Error('connection lost') }
            return { rows: [] }
          },
          release: (broken?: boolean) => { if (number === 1) releasedBroken = broken === true },
        }
      },
    }
    expect(await applyMigrations(pool as never, [migrations[0]])).toEqual(['001_one.sql'])
    expect(releasedBroken).toBe(true)
    expect(calls.filter((sql) => sql.includes('pg_advisory_xact_lock'))).toHaveLength(2)
  })
})
