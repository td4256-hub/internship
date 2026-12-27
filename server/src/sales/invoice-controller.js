import { z } from 'zod'
import { policy, save, submit, list as listInvoices, get } from './invoices.js'
const date = z.iso.date().refine(d => !d.startsWith('0000'))
export function registerInvoices(route, query) {
  const list = query
    .extend({
      status: z
        .enum(['draft', 'submitted', 'approved', 'issued', 'cancelled'])
        .optional(),
      approval: z
        .enum(['not_submitted', 'pending', 'approved', 'rejected'])
        .optional(),
      from: date.optional(),
      to: date.optional(),
      sort: z.enum(['newest', 'oldest', 'total']).default('newest'),
    })
    .refine((q) => !q.from || !q.to || q.from <= q.to, 'Invalid date range')
  const read = 'invoices.read customers.read products.read'
  route('get', '/invoices', read, (r) => {
    const q = list.parse(r.query)
    return listInvoices(q)
  })
  route('get', '/invoices/policy', read, policy)
  route('get', '/invoices/:id', read, (_, id) =>
    get(id),
  )
  route('post', '/invoices', read + ' invoices.write', (r, id) => save(r.body, r.authUser.id, id))
  route('patch', '/invoices/:id', read + ' invoices.write', (r, id) => save(r.body, r.authUser.id, id))
  route('post', '/invoices/:id/submit', read + ' invoices.submit', (r, id) => submit(r.body, r.authUser.id, id))
}
