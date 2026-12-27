import { customer as customerSchema } from './customer.js'
import { z } from 'zod'
import { fail, transaction } from './store.js'
import * as repository from './invoice-store.js'
const { detail } = repository
import { calculate, rate } from './money.js'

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
export function policy() {
  const demoTax = '0'
  const maxDiscount = '0'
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
async function lockedDraft(db, id, revision) {
  // SELECT FOR UPDATE also applies UPDATE RLS. Check a visible locked draft
  // first so submitted invoices produce the same 409 as stale revisions.
  eligible(await detail(db, id), revision)
  const row = await detail(db, id, true)
  eligible(row, revision)
  return row
}
async function price(db, body, previous = []) {
  const customer = await repository.customer(db, body.customer_id)
  if (!customer.is_active || !customerSchema.safeParse(customer).success)
    fail('Check the customer details and active status')
  const keys = body.items.map((i) => i.product_id)
  if (new Set(keys).size !== keys.length)
    fail('Combine repeated products into one quantity')
  const rows = await repository.products(db, keys)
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
export async function save(input, actor, id) {
  const body = (id ? draft.extend({ revision: version }) : draft)
    .refine(datesValid, 'Due date precedes invoice date')
    .parse(input)
  return transaction(async (db) => {
    const old = id ? await lockedDraft(db, id, body.revision) : null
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
    const row = await repository.save(db, args, id, actor)
    await repository.replaceItems(db, row.invoice_id, items, Boolean(id))
    const saved = await detail(db, row.invoice_id)
    reconcile(saved, items, totals)
    return saved
  })
}
export async function submit(input, actor, id) {
  const { revision } = z.strictObject({ revision: version }).parse(input)
  return transaction(async (db) => {
    const row = await lockedDraft(db, id, revision)
    if (!row.items.length) fail('Add at least one product')
    const { totals } = await price(db, row, row.items)
    reconcile(row, row.items, totals)
    await repository.submit(db, id, actor)
    return detail(db, id)
  })
}

export const list = q => repository.list(q)
export const get = id => transaction(db => detail(db,id))
