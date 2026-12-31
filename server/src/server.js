import { app } from './app.js'
import { env } from './config/env.js'
import { closeRuntimeDatabase, validateRuntimeDatabase } from './config/runtime-database.js'

await validateRuntimeDatabase()
const server = app.listen(env.PORT, () => console.log(`API listening on ${env.PORT}`))
let closing = false
function shutdown() {
  if (closing) return
  closing = true
  server.close(() => { void closeRuntimeDatabase().then(() => process.exit(0)) })
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
