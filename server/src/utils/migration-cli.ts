import { pool, closeDatabase } from '../config/migration-database.js'
import { applyMigrations, loadMigrations, migrationStatus } from './migrations.js'

const command = process.argv[2]
try {
  const migrations = await loadMigrations()
  if (command === 'validate') {
    console.log(`Validated ${migrations.length} ordered migration files and checksums (SQL execution not tested)`)
  } else if (command === 'status' || command === 'apply') {
    if (!pool) throw new Error('DATABASE_URL is required')
    if (command === 'status') {
      const status = await migrationStatus(pool, migrations)
      console.log(`${status.applied.length} applied, ${status.pending.length} pending`)
      for (const item of status.pending) console.log(`PENDING ${item.name}`)
    } else {
      const applied = await applyMigrations(pool, migrations)
      console.log(`Applied ${applied.length} migration(s)`)
    }
  } else throw new Error('Use validate, status, or apply')
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
} finally { await closeDatabase() }
