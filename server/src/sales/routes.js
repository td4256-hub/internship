import { registerInvoices } from './invoice-controller.js'
import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, requirePermission } from '../auth/middleware.js'
import { directoryController as directory, salesController } from './controller.js'
export const salesRoutes = Router()
export const id = z.uuid().transform((v) => v.toLowerCase())
export const query = z.strictObject({
  search: z.string().trim().max(150).default(''),
  limit: z.coerce.number().int().min(1).max(100).default(15),
  offset: z.coerce.number().int().min(0).max(10000000).default(0),
})
export function route(method, path, permissions, action) {
  salesRoutes[method](path, requireAuth, ...permissions.split(' ').map(requirePermission), salesController(method, action))
}
route('get', '/customers', 'customers.read', (r) =>
  directory.customers(query.parse(r.query)),
)
route('get', '/customers/:id', 'customers.read', (_, key) =>
  directory.customer(key),
)
route('post', '/customers', 'customers.read customers.write', (r) =>
  directory.save(r.body),
)
route('patch', '/customers/:id', 'customers.read customers.write', (r, key) =>
  directory.save(r.body, key),
)
route('get', '/products', 'products.read', (r) =>
  directory.products(query.extend({ category: id.optional() }).parse(r.query)),
)
route('get', '/products/:id', 'products.read', (_, key) =>
  directory.product(key),
)
route('get', '/categories', 'products.read', () => directory.categories())

registerInvoices(route, query)
