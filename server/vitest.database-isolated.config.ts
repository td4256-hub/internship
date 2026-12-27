import { defineConfig } from 'vitest/config'
export default defineConfig({test:{include:['integration/database.spec.ts'],setupFiles:['integration/database-isolated.setup.ts']}})
