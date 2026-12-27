import { registerInvoices } from './invoices.js'
import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, requirePermission } from '../auth/middleware.js'
import { directory } from './store.js'
export const salesRoutes = Router()
export const id = z.uuid().transform((v) => v.toLowerCase())
export const query = z.strictObject({
  search: z.string().trim().max(150).default(''),
  limit: z.coerce.number().int().min(1).max(100).default(15),
  offset: z.coerce.number().int().min(0).max(10000000).default(0),
})
const optional = (s) =>
  z
    .union([s, z.literal(''), z.null()])
    .transform((v) => v || null)
    .optional()
export const customer = z.strictObject({
  customer_name: z
    .string()
    .trim()
    .min(1)
    .max(150)
    .transform((v) => v.replace(/\s+/g, ' ')),
  email: optional(z.string().trim().max(150).pipe(z.email())),
  phone: optional(
    z
      .string()
      .trim()
      .max(30)
      .regex(/^\+?[\d ()-]+$/)
      .refine(
        (v) => /^\d{7,15}$/.test(v.replace(/\D/g, '')),
        'Enter 7 to 15 digits',
      ),
  ),
  billing_address: optional(z.string().trim().max(2000)),
  is_active: z.boolean().optional(),
})
export function route(method, path, permissions, action) {
  salesRoutes[method](
    path,
    requireAuth,
    ...permissions.split(' ').map(requirePermission),
    async (req, res) => {
      try {
        const data = await action(
          req,
          req.params.id ? id.parse(req.params.id) : undefined,
        )
        res
          .status(method === 'post' && !req.params.id ? 201 : 200)
          .json({ data })
      } catch (e) {
        const issue = e instanceof z.ZodError ? e.issues[0] : null
        const status = issue ? 400 : (e.salesStatus ?? 503)
        const message = issue
          ? [issue.path.join('.'), issue.message].join(' ').trim()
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
    },
  )
}
route('get', '/customers', 'customers.read', (r) =>
  directory.customers(query.parse(r.query)),
)
route('get', '/customers/:id', 'customers.read', (_, key) =>
  directory.customer(key),
)
route('post', '/customers', 'customers.read customers.write', (r) =>
  directory.save(customer.parse(r.body)),
)
route('patch', '/customers/:id', 'customers.read customers.write', (r, key) =>
  directory.save(
    customer
      .partial()
      .refine((v) => Object.keys(v).length > 0)
      .parse(r.body),
    key,
  ),
)
route('get', '/products', 'products.read', (r) =>
  directory.products(query.extend({ category: id.optional() }).parse(r.query)),
)
route('get', '/products/:id', 'products.read', (_, key) =>
  directory.product(key),
)
route('get', '/categories', 'products.read', () => directory.categories())

registerInvoices(route, query)
