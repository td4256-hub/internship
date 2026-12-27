import { customer as customerSchema } from './customer.js'
import { env as environment } from 'node:process'
import { z } from 'zod'
import { fail, one, page, transaction } from './store.js'
import { calculate, rate } from './money.js'

const select =
  "SELECT i.*,i.invoice_date::text AS date_text,i.due_date::text AS due_text,c.customer_name,c.billing_address,c.email,c.phone,c.is_active,(SELECT rejection_reason FROM public.approval_history h WHERE h.invoice_id=i.invoice_id AND event_type='rejected' ORDER BY submission_number DESC LIMIT 1) AS rejection_reason FROM public.invoices i JOIN public.customers c USING(customer_id)"
const lock = ' FOR UPDATE OF i'
const date = z.iso.date().refine((d) => !d.startsWith('0000'))
const datesValid = (q) => !q.due_date || q.due_date >= q.invoice_date
const version = z.number().int().positive()
const decimal = z.union([z.string(), z.number()]).transform(String)
const positiveId = z.uuid().transform((v) => v.toLowerCase())
const draft = z.strictObject({
  customer_id: positiveId,
  invoice_date: date,
  due_date: date.nullish(),
  discount_percent: decimal.default('0'),
  demo_tax_percent: decimal,
  items: z
    .array(z.strictObject({ product_id: positiveId, quantity: decimal }))
    .min(1)
    .max(100),
})
function policy() {
  const demoTax = environment.SALES_DEMO_TAX_PERCENT ?? '0'
  const maxDiscount = environment.SALES_MAX_DISCOUNT_PERCENT ?? '0'
  try {
    rate(demoTax)
    rate(maxDiscount)
  } catch {
    fail('Invalid sales configuration', 503)
  }
  return { demoTax, maxDiscount }
}
function eligible(row, revision) {
  if (
    row.invoice_status !== 'draft' ||
    row.approval_status !== 'not_submitted' ||
    row.revision !== revision
  )
    fail('Draft changed or locked. Reload before continuing.', 409)
  if (row.discount_percent === null || row.demo_tax_percent === null)
    fail('Legacy invoice needs pricing review', 409)
}
async function detail(db, id, writing = false) {
  const row = await one(
    db,
    select + ' WHERE i.invoice_id=$1' + (writing ? lock : ''),
    [id],
  )
  const { rows } = await db.query(
    'SELECT l.*,p.sku,p.product_name,p.is_stock_item,p.unit FROM public.invoice_items l LEFT JOIN public.products p USING(product_id) WHERE l.invoice_id=$1 ORDER BY l.invoice_item_id',
    [id],
  )
  return { ...row, items: rows }
}
async function price(db, body, previous = []) {
  const customer = await one(
    db,
    'SELECT customer_name,email,phone,billing_address,is_active FROM public.customers WHERE customer_id=$1 FOR SHARE',
    [body.customer_id],
  )
  if (!customer.is_active || !customerSchema.safeParse(customer).success)
    fail('Check the customer details and active status')
  const keys = body.items.map((i) => i.product_id)
  if (new Set(keys).size !== keys.length)
    fail('Combine repeated products into one quantity')
  const { rows } = await db.query(
    'SELECT product_id,selling_price,is_active FROM public.products WHERE product_id=ANY($1::uuid[]) ORDER BY product_id FOR SHARE',
    [keys],
  )
  const items = body.items.map((item) => {
    const product = rows.find((p) => p.product_id === item.product_id)
    if (!product?.is_active) fail('Missing or inactive product')
    return {
      ...item,
      unit_price:
        previous.find((p) => p.product_id === item.product_id)?.unit_price ??
        product.selling_price,
    }
  })
  const rules = policy()
  let totals
  try {
    if (rate(body.discount_percent) > rate(rules.maxDiscount))
      fail('Discount exceeds configured limit')
    if (rate(body.demo_tax_percent) !== rate(rules.demoTax))
      fail('Tax configuration changed. Refresh the editor.', 409)
    totals = calculate(items, body.discount_percent, rules.demoTax)
  } catch (e) {
    fail(e.message, e.salesStatus)
  }
  return { items, totals }
}
// PostgreSQL computes line_total and grand_total independently of the JS engine.
// Compare by product because UUID ordering can differ from the editor order.
function reconcile(row, items, totals) {
  const actual = new Map(row.items.map((line) => [line.product_id, line]))
  const linesMatch =
    actual.size === items.length &&
    row.items.length === items.length &&
    items.every((item, index) => {
      const line = actual.get(item.product_id)
      return (
        line &&
        line.unit_price === item.unit_price &&
        line.line_total === totals.lines[index] &&
        Number(line.quantity) === Number(item.quantity)
      )
    })
  const amountsMatch = [
    'subtotal',
    'discount_amount',
    'tax_amount',
    'grand_total',
  ].every((key) => row[key] === totals[key])
  if (!linesMatch || !amountsMatch)
    fail('Review saved items and totals before submission', 409)
}
async function save(r, id) {
  const body = (id ? draft.extend({ revision: version }) : draft)
    .refine(datesValid, 'Due date precedes invoice date')
    .parse(r.body)
  return transaction(async (db) => {
    const old = id ? await detail(db, id, true) : null
    if (old) eligible(old, body.revision)
    const { items, totals } = await price(db, body, old?.items)
    const args = [
      body.customer_id,
      body.invoice_date,
      body.due_date,
      body.discount_percent,
      body.demo_tax_percent,
      totals.subtotal,
      totals.discount_amount,
      totals.tax_amount,
    ]
    const row = id
      ? await one(
          db,
          'UPDATE public.invoices SET customer_id=$1,invoice_date=$2,due_date=$3,discount_percent=$4,demo_tax_percent=$5,subtotal=$6,discount_amount=$7,tax_amount=$8,revision=revision+1 WHERE invoice_id=$9 RETURNING invoice_id',
          [...args, id],
        )
      : await one(
          db,
          'INSERT INTO public.invoices(customer_id,invoice_date,due_date,discount_percent,demo_tax_percent,subtotal,discount_amount,tax_amount,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING invoice_id',
          [...args, r.authUser.id],
        )
    if (id)
      await db.query('DELETE FROM public.invoice_items WHERE invoice_id=$1', [
        id,
      ])
    await db.query(
      'INSERT INTO public.invoice_items(invoice_id,product_id,quantity,unit_price) SELECT $1,product_id,quantity,unit_price FROM jsonb_to_recordset($2::jsonb) AS l(product_id uuid,quantity numeric,unit_price numeric)',
      [row.invoice_id, JSON.stringify(items)],
    )
    const saved = await detail(db, row.invoice_id)
    reconcile(saved, items, totals)
    return saved
  })
}
async function submit(r, id) {
  const { revision } = z.strictObject({ revision: version }).parse(r.body)
  return transaction(async (db) => {
    const row = await detail(db, id, true)
    eligible(row, revision)
    if (!row.items.length) fail('Add at least one product')
    const { totals } = await price(db, row, row.items)
    reconcile(row, row.items, totals)
    await one(
      db,
      "UPDATE public.invoices SET invoice_status='submitted',approval_status='pending',submitted_by=$2,submitted_at=now(),revision=revision+1 WHERE invoice_id=$1 RETURNING invoice_id",
      [id, r.authUser.id],
    )
    await one(
      db,
      "INSERT INTO public.approval_history(invoice_id,submission_number,event_type,submitted_by,submitted_at) SELECT i.invoice_id,1+coalesce((SELECT max(submission_number) FROM public.approval_history WHERE invoice_id=$1),0),'submitted',i.submitted_by,i.submitted_at FROM public.invoices i WHERE i.invoice_id=$1 RETURNING approval_history_id",
      [id],
    )
    return detail(db, id)
  })
}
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
    const order = {
      newest: 'i.invoice_date DESC,i.created_at DESC',
      oldest: 'i.invoice_date,i.created_at',
      total: 'i.grand_total DESC',
    }[q.sort]
    return page(
      select +
        " WHERE strpos(lower(concat_ws(' ',c.customer_name,i.invoice_number,i.invoice_id::text)),lower($1))>0 AND ($2::text IS NULL OR i.invoice_status=$2) AND ($3::text IS NULL OR i.approval_status=$3) AND ($4::date IS NULL OR i.invoice_date>=$4) AND ($5::date IS NULL OR i.invoice_date<=$5) ORDER BY " +
        order +
        ',i.invoice_id',
      [q.search, q.status, q.approval, q.from, q.to],
      q,
    )
  })
  route('get', '/invoices/policy', read, policy)
  route('get', '/invoices/:id', read, (_, id) =>
    transaction(async (db) => {
      await db.query(
        'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY',
      )
      return detail(db, id)
    }),
  )
  route('post', '/invoices', read + ' invoices.write', save)
  route('patch', '/invoices/:id', read + ' invoices.write', save)
  route('post', '/invoices/:id/submit', read + ' invoices.submit', submit)
}
