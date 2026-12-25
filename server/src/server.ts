import { app } from './app.js'
import { closeDatabase } from './config/database.js'
import { env } from './config/env.js'

const server = app.listen(env.PORT, () => console.log(`API listening on ${env.PORT}`))
let closing = false
async function shutdown() {
  if (closing) return
  closing = true
  server.close(async () => {
    try { await closeDatabase(); process.exit(0) }
    catch (error) { console.error(error); process.exit(1) }
  })
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
