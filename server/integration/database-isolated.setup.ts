import { vi } from 'vitest'
// Run the existing rollback-only database suite on local PostgreSQL only.
vi.mock('../src/config/migration-database.js', async () => {
  const { Pool } = await import('pg')
  return {pool:new Pool({host:'127.0.0.1',port:55434,user:'postgres',database:'postgres'})}
})
