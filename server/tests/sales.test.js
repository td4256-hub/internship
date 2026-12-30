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
  const agent = request(app)
  return agent[method]('/api/v1/' + url).set('Authorization', 'Bearer mock')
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
  expect(db.query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO public.customers'), ['Sample Co'])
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
  expect(db.query).toHaveBeenCalledWith(expect.stringContaining('FROM public.products'), ['sku', id, 16, 0])
  for (const path of ['customers', 'products'])
    await api('get', path + '/' + id).expect(404)
})

const body = {
  customer_id: id,
  invoice_date: '2026-12-20',
  demo_tax_percent: '0',
  items: [{ product_id: id, quantity: 1 }],
}
const saved = {
  ...body,
  invoice_id: id,
  invoice_status: 'draft',
  approval_status: 'not_submitted',
  revision: 1,
  discount_percent: '0',
  subtotal: '1.00',
  discount_amount: '0.00',
  tax_amount: '0.00',
  grand_total: '1.00',
}
function fixture(row = saved) {
  db.query.mockImplementation(async (sql) => {
    if (sql.startsWith('SELECT i.*')) return { rows: [row] }
    if (sql.startsWith('SELECT l.*'))
      return {
        rows: [
          {
            product_id: id,
            quantity: '1.000',
            unit_price: '1.00',
            line_total: '1.00',
          },
        ],
      }
    if (sql.includes('FROM public.customers'))
      return { rows: [{ customer_name: 'Example', is_active: true }] }
    if (sql.includes('FROM public.products'))
      return {
        rows: [{ product_id: id, is_active: true, selling_price: '1.00' }],
      }
    return { rows: [{ invoice_id: id }] }
  })
}
it.each([
  { items: [] },
  { items: [{ product_id: id, quantity: 0 }] },
  { unit_price: 5 },
  { discount_percent: '101' },
  { demo_tax_percent: '999' },
  { due_date: '2026-12-19' },
  { items: [{ ...body.items[0], unit_price: 1 }] },
])('rejects invalid draft %o', async (changes) => {
  fixture()
  await api('post', 'invoices')
    .send({ ...body, ...changes })
    .expect(400)
})
it('rolls back a failed line insert and masks SQL errors', async () => {
  fixture()
  const query = db.query.getMockImplementation()
  db.query.mockImplementation((sql) => {
    if (sql.includes('INSERT INTO public.invoice_items')) throw Error('private')
    return query(sql)
  })
  const result = await api('post', 'invoices').send(body).expect(503)
  expect(result.text).not.toContain('private')
  expect(db.query).toHaveBeenLastCalledWith('ROLLBACK')
})
it('saves and edits a draft then submits without touching inventory or payments', async () => {
  fixture()
  await api('post', 'invoices').send(body).expect(201)
  await api('patch', 'invoices/' + id)
    .send({ ...body, revision: 1 })
    .expect(200)
  await api('post', 'invoices/' + id + '/submit')
    .send({ revision: 1 })
    .expect(200)
  const sql = db.query.mock.calls.map(([s]) => s).join(' ')
  expect(sql).toContain('INSERT INTO public.approval_history')
  expect(sql).not.toMatch(/stock_movements|payments|UPDATE public.inventory/)
})
it('rejects concurrent edits, repeat submissions and editing submitted rows', async () => {
  fixture()
  await api('patch', 'invoices/' + id)
    .send({ ...body, revision: 2 })
    .expect(409)
  fixture({ ...saved, invoice_status: 'submitted' })
  await api('post', 'invoices/' + id + '/submit')
    .send({ revision: 1 })
    .expect(409)
  await api('patch', 'invoices/' + id)
    .send({ ...body, revision: 1 })
    .expect(409)
})
it.each(['customers', 'products'])(
  'rechecks active %s before submission',
  async (table) => {
    fixture()
    const query = db.query.getMockImplementation()
    db.query.mockImplementation((sql) =>
      sql.includes('FROM public.' + table)
        ? {
            rows: [
              { customer_name: 'Example', product_id: id, is_active: false },
            ],
          }
        : query(sql),
    )
    await api('post', 'invoices/' + id + '/submit')
      .send({ revision: 1 })
      .expect(400)
    expect(db.query).toHaveBeenLastCalledWith('ROLLBACK')
  },
)
it('requires separate permission for submission', async () => {
  authDependencies.findUser.mockResolvedValue({
    ...sales,
    permissions: sales.permissions.filter((p) => p !== 'invoices.submit'),
  })
  await api('post', 'invoices/' + id + '/submit')
    .send({ revision: 1 })
    .expect(403)
  expect(db.query).not.toHaveBeenCalled()
})
it('rejects changed server totals at submission', async () => {
  fixture({ ...saved, grand_total: '99.00' })
  await api('post', 'invoices/' + id + '/submit')
    .send({ revision: 1 })
    .expect(409)
  expect(db.query).toHaveBeenLastCalledWith('ROLLBACK')
})
it('does not expose connection errors', async () => {
  db.connect.mockRejectedValueOnce(Error('private'))
  const res = await api('post', 'invoices').send(body).expect(503)
  expect(res.text).not.toContain('private')
})

it('rejects conflicting generated line amounts before writing history', async () => {
  fixture()
  const query = db.query.getMockImplementation()
  db.query.mockImplementation((sql) =>
    sql.startsWith('SELECT l.*')
      ? {
          rows: [
            {
              product_id: id,
              quantity: '1.000',
              unit_price: '1.00',
              line_total: '0.01',
            },
          ],
        }
      : query(sql),
  )
  await api('post', 'invoices/' + id + '/submit')
    .send({ revision: 1 })
    .expect(409)
  expect(db.query).toHaveBeenLastCalledWith('ROLLBACK')
  expect(
    db.query.mock.calls.some(([sql]) =>
      sql.includes('INSERT INTO public.approval_history'),
    ),
  ).toBe(false)
})
it.each(['customers', 'products', 'categories', 'invoices', 'invoices/policy'])(
  'requires authentication on %s',
  async (path) => {
    await request(app)
      .get('/api/v1/' + path)
      .expect(401)
  },
)
it.each(['customers.write', 'invoices.write', 'invoices.submit'])(
  'denies missing %s before data access',
  async (permission) => {
    authDependencies.findUser.mockResolvedValue({
      ...sales,
      permissions: sales.permissions.filter((p) => p !== permission),
    })
    const path =
      permission === 'customers.write'
        ? 'customers'
        : permission === 'invoices.write'
          ? 'invoices'
          : 'invoices/' + id + '/submit'
    await api('post', path).send({}).expect(403)
    expect(db.query).not.toHaveBeenCalled()
  },
)
it('uses bound parameters for sorting, approval, status, dates and pagination', async () => {
  await api(
    'get',
    'invoices?search=alpha&approval=pending&status=submitted&from=2026-01-01&to=2026-12-31&offset=20&limit=10&sort=total',
  ).expect(200)
  expect(db.query).toHaveBeenCalledWith(
    expect.stringContaining('ORDER BY i.grand_total DESC'),
    ['alpha', 'submitted', 'pending', '2026-01-01', '2026-12-31', 11, 20],
  )
  await api('get', 'invoices?from=2026-02-01&to=2026-01-01').expect(400)
})

it('keeps unapproved rates disabled even if demo environment variables are set', async () => {
  vi.stubEnv('SALES_MAX_DISCOUNT_PERCENT', '10')
  vi.stubEnv('SALES_DEMO_TAX_PERCENT', '5')
  try {
    const result = await api('get', 'invoices/policy').expect(200)
    expect(result.body.data).toEqual({demoTax: '0', maxDiscount: '0'})
    fixture()
    await api('post', 'invoices').send({...body, discount_percent: '10', demo_tax_percent: '5'}).expect(400)
  } finally { vi.unstubAllEnvs() }
})
it('denies inactive identities before any sales query', async () => {
  authDependencies.findUser.mockResolvedValue(null)
  await api('post', 'invoices').send(body).expect(403)
  expect(db.query).not.toHaveBeenCalled()
})
it('maps transaction conflicts to reloadable 409 responses', async () => {
  db.query.mockRejectedValueOnce(Object.assign(Error('private SQL'), {code:'40001'}))
  const result = await api('post', 'invoices').send(body).expect(409)
  expect(result.text).not.toContain('private SQL')
})
it('uses the authenticated actor only inside a transaction and releases connections', async () => {
  await api('get','products').expect(200)
  expect(db.query.mock.calls[0][0]).toBe('BEGIN ISOLATION LEVEL REPEATABLE READ')
  expect(db.query.mock.calls[1]).toEqual(["SELECT set_config('vhir.actor_id', $1, true)", [id]])
  expect(db.query).toHaveBeenLastCalledWith('COMMIT')
  expect(db.release).toHaveBeenCalled()
})
it('allows a rejected invoice to be viewed, edited and resubmitted', async () => {
  const rejected = {
    ...saved,
    invoice_status: 'draft',
    approval_status: 'not_submitted',
    revision: 2,
    rejection_reason: 'Incorrect invoice details',
  }

  fixture(rejected)

  const view = await api('get', 'invoices/' + id).expect(200)
  expect(JSON.stringify(view.body)).toContain('Incorrect invoice details')

  await api('patch', 'invoices/' + id)
    .send({ ...body, revision: 2 })
    .expect(200)

  fixture({ ...rejected, revision: 3 })

  await api('post', 'invoices/' + id + '/submit')
    .send({ revision: 3 })
    .expect(200)

  const sql = db.query.mock.calls.map(([query]) => query).join(' ')

  expect(sql).toContain('SELECT rejection_reason FROM public.approval_history')
  expect(sql).toContain('INSERT INTO public.approval_history')
  expect(sql).toContain("'submitted'")
  expect(sql).not.toMatch(/UPDATE public\.approval_history|DELETE FROM public\.approval_history/)
})