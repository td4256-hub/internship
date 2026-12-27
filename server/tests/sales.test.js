import { it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import { app } from '../src/app.js'
import { authDependencies } from '../src/auth/dependencies.js'
const db = vi.hoisted(() => ({
  query: vi.fn(),
  connect: vi.fn(),
  release: vi.fn(),
}))
vi.mock('../src/config/runtime-database.js', () => ({ runtimePool: db }))
const id = '11111111-1111-4111-8111-111111111111'
const sales = {
  id,
  permissions: [
    'customers.read',
    'customers.write',
    'products.read',
    'invoices.read',
    'invoices.write',
    'invoices.submit',
  ],
}
function api(method, url) {
  return request(app)
    [method]('/api/v1/' + url)
    .set('Authorization', 'Bearer mock')
}
beforeEach(() => {
  vi.restoreAllMocks()
  vi.spyOn(authDependencies, 'verify').mockResolvedValue({ id })
  vi.spyOn(authDependencies, 'findUser').mockResolvedValue(sales)
  db.query.mockReset().mockResolvedValue({ rows: [] })
  db.connect.mockResolvedValue(db)
})
it('requires identity and permissions', async () => {
  await request(app).get('/api/v1/customers').expect(401)
  authDependencies.findUser.mockResolvedValue({ permissions: [] })
  await api('get', 'products').expect(403)
  expect(db.query).not.toHaveBeenCalled()
})
it('normalizes, reads and edits customers without deleting history', async () => {
  db.query.mockResolvedValue({ rows: [{ customer_id: id }] })
  await api('post', 'customers')
    .send({ customer_name: '  Sample  Co ' })
    .expect(201)
  expect(db.query.mock.calls[0][1]).toEqual(['Sample Co'])
  await api('get', 'customers/' + id).expect(200)
  await api('patch', 'customers/' + id)
    .send({ is_active: false })
    .expect(200)
  await api('get', 'customers?search=Sample').expect(200)
})
it.each([
  { customer_name: ' ' },
  { customer_name: 'A', email: 'bad' },
  { customer_name: 'A', phone: 'abc' },
])('rejects bad customer %o', async (body) => {
  await api('post', 'customers').send(body).expect(400)
})
it('binds catalogue filters and handles missing references', async () => {
  await api('get', 'products?category=' + id + '&search=sku').expect(200)
  expect(db.query.mock.calls[0][1]).toEqual(['sku', id, 16, 0])
  for (const path of ['customers', 'products'])
    await api('get', path + '/' + id).expect(404)
})
