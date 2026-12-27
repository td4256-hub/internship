import { z } from 'zod'
import { withSalesActor } from './store.js'
import { salesService } from './service.js'
const id = z.uuid().transform(v => v.toLowerCase())
export function salesController(method, action) {
  return async (req, res) => {
    try {
      const data = await withSalesActor(req.authUser.id, () => action(
        req,
        req.params.id ? id.parse(req.params.id) : undefined,
      ))
      res
        .status(method === 'post' && !req.params.id ? 201 : 200)
        .json({ data })
    } catch (e) {
      const issue = e instanceof z.ZodError ? e.issues[0] : null
      const status = issue ? 400 : (e.salesStatus ?? (['40001', '40P01'].includes(e.code) ? 409 : 503))
      const message = issue
        ? [issue.path.join('.'), issue.message].join(' ').trim()
        : status === 409 && !e.salesStatus
          ? 'Draft changed. Reload before continuing.'
          : e.salesStatus
          ? e.message
          : 'Sales data unavailable. Check connection and access.'
      res.status(status).json({
        error: {
          code:
            {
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
export const directoryController = salesService
