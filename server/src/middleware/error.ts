import type { ErrorRequestHandler } from 'express'

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  console.error(error instanceof Error ? error.message : 'Unknown server error')
  res.status(500).json({ error: { code: 'internal_error', message: 'Internal server error' } })
}
