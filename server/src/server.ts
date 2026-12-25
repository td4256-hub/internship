import { app } from './app.js'
import { env } from './config/env.js'

const server = app.listen(env.PORT, () => console.log(`API listening on ${env.PORT}`))
let closing = false
function shutdown() {
  if (closing) return
  closing = true
  server.close(() => process.exit(0))
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
