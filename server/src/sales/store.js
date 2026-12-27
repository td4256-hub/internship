import { AsyncLocalStorage } from 'node:async_hooks'
import { runtimePool } from '../config/runtime-database.js'
export function fail(message, status = 400) {
  throw Object.assign(new Error(message), { salesStatus: status })
}
const context = new AsyncLocalStorage()
export function connection() {
  return context.getStore() ?? runtimePool ?? fail('Sales database unavailable', 503)
}
export async function one(db, sql, args) {
  const { rows } = await db.query(sql, args)
  return rows[0] ?? fail('Record not found', 404)
}
export async function transaction(work) {
  if (context.getStore()) return work(context.getStore())
  const db = await connection().connect()
  let broken = false
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ')
    const value = await work(db)
    await db.query('COMMIT')
    return value
  } catch (error) {
    try {
      await db.query('ROLLBACK')
    } catch {
      broken = true
    }
    throw error
  } finally {
    db.release(broken)
  }
}
export async function withSalesActor(actor, work) {
  return transaction(async (db) => {
    await db.query("SELECT set_config('vhir.actor_id', $1, true)", [actor])
    return context.run(db, work)
  })
}
export async function page(sql, args, { limit, offset }) {
  const { rows } = await connection().query(
    sql + ' LIMIT $' + (args.length + 1) + ' OFFSET $' + (args.length + 2),
    [...args, limit + 1, offset],
  )
  return { rows: rows.slice(0, limit), more: rows.length > limit }
}
export const productSelect =
  'SELECT p.*,c.category_name FROM public.products p LEFT JOIN public.categories c USING(category_id)'
export const directory = {
  customers: (q) =>
    page(
      "SELECT * FROM public.customers WHERE strpos(lower(concat_ws(' ',customer_name,email,phone)),lower($1))>0 ORDER BY customer_name,customer_id",
      [q.search],
      q,
    ),
  customer: (id) =>
    one(connection(), 'SELECT * FROM public.customers WHERE customer_id=$1', [
      id,
    ]),
  products: (q) =>
    page(
      productSelect +
        " WHERE strpos(lower(p.product_name||' '||p.sku),lower($1))>0 AND ($2::uuid IS NULL OR p.category_id=$2) ORDER BY p.product_name,p.product_id",
      [q.search, q.category],
      q,
    ),
  product: (id) =>
    one(connection(), productSelect + ' WHERE product_id=$1', [id]),
  categories: async () =>
    (
      await connection().query(
        'SELECT category_id,category_name FROM public.categories WHERE is_active ORDER BY category_name',
      )
    ).rows,
  save: (fields, id) => {
    const keys = Object.keys(fields)
    const slots = keys.map((_, i) => '$' + (i + 1))
    const sql = id
      ? 'UPDATE public.customers SET ' +
        keys.map((k, i) => k + '=' + slots[i]).join(',') +
        ' WHERE customer_id=$' +
        (keys.length + 1)
      : 'INSERT INTO public.customers (' +
        keys.join(',') +
        ') VALUES (' +
        slots.join(',') +
        ')'
    return one(connection(), sql + ' RETURNING *', [
      ...Object.values(fields),
      ...(id ? [id] : []),
    ])
  },
}
