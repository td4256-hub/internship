import { copyFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const serverRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const destination = resolve(serverRoot, 'dist', 'certificates')
mkdirSync(destination, { recursive: true })
copyFileSync(resolve(serverRoot, 'certificates', 'supabase-ca.crt'), resolve(destination, 'supabase-ca.crt'))
