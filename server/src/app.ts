import { salesRoutes } from './sales/routes.js'
import express from 'express'
import cors from 'cors'
import { env } from './config/env.js'
import { errorHandler } from './middleware/error.js'
import { authRoutes } from './auth/routes.js'
import { financeRoutes } from './finance/routes.js'

export const app = express()
app.use(cors({ origin: env.CLIENT_URL }))
app.use(express.json())
app.get('/api/v1/health', (_req, res) => res.json({ status: 'ok' }))
app.use('/api/v1', authRoutes)
app.use('/api/v1', salesRoutes)
app.use('/api/v1', financeRoutes)
app.use(errorHandler)
