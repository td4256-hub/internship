import { defineConfig } from 'vitest/config'
export default defineConfig({test:{include:['integration/database.spec.js'],setupFiles:['integration/database-isolated.setup.js']}})
