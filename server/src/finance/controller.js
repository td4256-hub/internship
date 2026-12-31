
import { z } from 'zod'
import { financeService } from './service.js'

export function financeController(action) {
  return async (req, res) => {
    try {
      const data = await action(req)

      res.status(200).json({ data })
    } catch (e) {console.error('FINANCE API ERROR:', e);
      const issue = e instanceof z.ZodError ? e.issues[0] : null

      const status = issue
        ? 400
        : (e.salesStatus ?? (
            ['40001', '40P01'].includes(e.code) ? 409 : 503
          ))

      const message = issue
        ? [issue.path.join('.'), issue.message].join(' ').trim()
        : status === 409 && !e.salesStatus
          ? 'Finance data changed. Reload before continuing.'
          : e.salesStatus
            ? e.message
            : 'Finance data unavailable. Check connection and access.'

      res.status(status).json({
        error: {
          code: {
            400: 'invalid_input',
            403: 'forbidden',
            404: 'not_found',
            409: 'conflict',
          }[status] ?? 'unavailable',
          message,
        },
      })
    }
  }
}

export const financeActions = financeService
