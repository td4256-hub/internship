import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { pool } from '../src/config/migration-database.js'

if (!pool) throw new Error('DATABASE_URL is required for database integration tests')
let client: PoolClient
const fixture = {
  role: '', permission: '', customer: '', supplier: '', supplier2: '', category: '', product: '', warehouse: '',
}
const token = randomUUID()

async function failure(sql: string, values: unknown[], code?: string) {
  await client.query('SAVEPOINT vhir_expected_failure')
  let error: Error & { code?: string } | undefined
  try { await client.query(sql, values) } catch (caught) { error = caught as Error & { code?: string } }
  await client.query('ROLLBACK TO SAVEPOINT vhir_expected_failure')
  await client.query('RELEASE SAVEPOINT vhir_expected_failure')
  expect(error, `Expected SQL failure: ${sql}`).toBeDefined()
  if (code) expect(error?.code).toBe(code)
}

beforeAll(async () => {
  client = await pool!.connect()
  await client.query('BEGIN')
  await client.query("SET LOCAL statement_timeout = '15s'")
  const role = await client.query<{ role_id: string }>("INSERT INTO public.roles(role_name) VALUES ('business_owner') ON CONFLICT (role_name) DO UPDATE SET role_name = EXCLUDED.role_name RETURNING role_id")
  fixture.role = role.rows[0].role_id
  const permission = await client.query<{ permission_id: string }>('INSERT INTO public.permissions(permission_name) VALUES ($1) RETURNING permission_id', [`integration_${token}`])
  fixture.permission = permission.rows[0].permission_id
  const customer = await client.query<{ customer_id: string }>('INSERT INTO public.customers(customer_name) VALUES ($1) RETURNING customer_id', [`integration_${token}`])
  fixture.customer = customer.rows[0].customer_id
  const supplier = await client.query<{ supplier_id: string }>('INSERT INTO public.suppliers(supplier_name) VALUES ($1) RETURNING supplier_id', [`integration_${token}`])
  fixture.supplier = supplier.rows[0].supplier_id
  const supplier2 = await client.query<{ supplier_id: string }>('INSERT INTO public.suppliers(supplier_name) VALUES ($1) RETURNING supplier_id', [`integration_other_${token}`])
  fixture.supplier2 = supplier2.rows[0].supplier_id
  const category = await client.query<{ category_id: string }>('INSERT INTO public.categories(category_name) VALUES ($1) RETURNING category_id', [`integration_${token}`])
  fixture.category = category.rows[0].category_id
  const product = await client.query<{ product_id: string }>('INSERT INTO public.products(category_id,sku,product_name,selling_price) VALUES ($1,$2,$3,10) RETURNING product_id', [fixture.category, `integration_${token}`, 'Integration product'])
  fixture.product = product.rows[0].product_id
  const warehouse = await client.query<{ warehouse_id: string }>('INSERT INTO public.warehouses(warehouse_name) VALUES ($1) RETURNING warehouse_id', [`integration_${token}`])
  fixture.warehouse = warehouse.rows[0].warehouse_id
})
afterAll(async () => {
  if (client) { try { await client.query('ROLLBACK') } finally { client.release() } }
  const check = await pool!.query('SELECT count(*)::int AS n FROM public.products WHERE product_id = $1', [fixture.product])
  expect(check.rows[0].n).toBe(0)
  await pool!.end()
})

describe('live database integrity, rollback-only', () => {
  it('rejects invalid role mappings and duplicate mappings', async () => {
    await failure('INSERT INTO public.role_permissions(role_id,permission_id) VALUES ($1,$2)', [randomUUID(), fixture.permission], '23503')
    await client.query('INSERT INTO public.role_permissions(role_id,permission_id) VALUES ($1,$2)', [fixture.role, fixture.permission])
    await failure('INSERT INTO public.role_permissions(role_id,permission_id) VALUES ($1,$2)', [fixture.role, fixture.permission], '23505')
  })
  it('rejects an application user without an auth identity', async () => {
    await failure('INSERT INTO public.users(user_id,role_id,full_name) VALUES ($1,$2,$3)', [randomUUID(), fixture.role, 'Synthetic'], '23503')
  })
  it('rejects invalid product values and duplicate SKUs', async () => {
    await failure('INSERT INTO public.products(sku,product_name,selling_price) VALUES ($1,$2,$3)', [`bad_${token}`, 'Bad', -1], '23514')
    await failure('INSERT INTO public.products(sku,product_name,selling_price) VALUES ($1,$2,$3)', [`integration_${token}`, 'Duplicate', 1], '23505')
  })
  it('rejects invalid category self-parenting', async () => {
    const id = randomUUID()
    await failure('INSERT INTO public.categories(category_id,category_name,parent_category_id) VALUES ($1,$2,$1)', [id, 'Self'], '23514')
  })
  it('rejects invalid invoice references, lifecycle and amounts', async () => {
    await failure('INSERT INTO public.invoices(invoice_number,customer_id,created_by) VALUES ($1,$2,$3)', [`inv_${token}`, randomUUID(), randomUUID()], '23503')
    await failure('INSERT INTO public.invoices(invoice_number,customer_id,created_by,invoice_status) VALUES ($1,$2,$3,$4)', [`invalid_${token}`, fixture.customer, randomUUID(), 'unknown'], '23514')
    await failure('INSERT INTO public.invoices(invoice_number,customer_id,created_by,subtotal,discount_amount) VALUES ($1,$2,$3,1,2)', [`bad_amount_${token}`, fixture.customer, randomUUID()], '23514')
  })
  it('rejects nonpositive invoice line quantity and invalid line references', async () => {
    await failure('INSERT INTO public.invoice_items(invoice_id,product_id,quantity,unit_price) VALUES ($1,$2,0,1)', [randomUUID(), fixture.product], '23514')
    await failure('INSERT INTO public.invoice_items(invoice_id,product_id,quantity,unit_price) VALUES ($1,$2,1,1)', [randomUUID(), fixture.product], '23503')
  })
  it('rejects payments without an issued invoice', async () => {
    const values = [randomUUID(), randomUUID(), randomUUID()]
    await failure('INSERT INTO public.payments(invoice_id,amount,idempotency_key,recorded_by) VALUES ($1,1,$2,$3)', values, 'P0001')
  })
  it('rejects invalid purchase order and line values', async () => {
    await failure('INSERT INTO public.purchase_orders(po_number,supplier_id,created_by) VALUES ($1,$2,$3)', [`po_${token}`, randomUUID(), randomUUID()], '23503')
    await failure('INSERT INTO public.purchase_order_items(purchase_order_id,product_id,quantity,unit_price) VALUES ($1,$2,-1,1)', [randomUUID(), fixture.product], '23514')
  })
  it('rejects invalid receipt amounts, reconciliation and references', async () => {
    await failure('INSERT INTO public.goods_receipts(purchase_order_id,warehouse_id,idempotency_key,received_by) VALUES ($1,$2,$3,$4)', [randomUUID(), fixture.warehouse, randomUUID(), randomUUID()], '23503')
    await failure('INSERT INTO public.goods_receipt_items(receipt_id,purchase_order_id,po_item_id,received_quantity,accepted_quantity,rejected_quantity) VALUES ($1,$2,$3,-1,0,0)', [randomUUID(), randomUUID(), randomUUID()], '23514')
    await failure('INSERT INTO public.goods_receipt_items(receipt_id,purchase_order_id,po_item_id,received_quantity,accepted_quantity,rejected_quantity) VALUES ($1,$2,$3,2,1,0)', [randomUUID(), randomUUID(), randomUUID()], '23514')
  })
  it('rejects invalid supplier finance values and relationships', async () => {
    await failure('INSERT INTO public.supplier_invoices(supplier_id,invoice_number,total_amount,recorded_by) VALUES ($1,$2,1,$3)', [randomUUID(), `bill_${token}`, randomUUID()], '23503')
    await failure('INSERT INTO public.supplier_invoices(supplier_id,invoice_number,total_amount,recorded_by) VALUES ($1,$2,-1,$3)', [fixture.supplier, `bad_bill_${token}`, randomUUID()], '23514')
    await failure('INSERT INTO public.supplier_payments(supplier_invoice_id,amount,idempotency_key,recorded_by) VALUES ($1,0,$2,$3)', [randomUUID(), randomUUID(), randomUUID()], '23514')
  })
  it('enforces unique balances and nonnegative stock', async () => {
    await client.query('INSERT INTO public.inventory_balances(product_id,warehouse_id) VALUES ($1,$2)', [fixture.product, fixture.warehouse])
    await failure('INSERT INTO public.inventory_balances(product_id,warehouse_id) VALUES ($1,$2)', [fixture.product, fixture.warehouse], '23505')
    await failure('UPDATE public.inventory_balances SET quantity_on_hand = -1 WHERE product_id = $1 AND warehouse_id = $2', [fixture.product, fixture.warehouse], '23514')
  })
  it('keeps draft and actual inventory in separate tables', async () => {
    const balance = await client.query('SELECT quantity_on_hand FROM public.inventory_balances WHERE product_id=$1 AND warehouse_id=$2', [fixture.product, fixture.warehouse])
    expect(balance.rows[0].quantity_on_hand).toBe('0.000')
    await failure('INSERT INTO public.draft_inventory(product_id,warehouse_id,planned_quantity,updated_by) VALUES ($1,$2,-1,$3)', [fixture.product, fixture.warehouse, randomUUID()], '23514')
  })
  it('applies positive and negative balance deltas without allowing negative stock', async () => {
    await client.query('SAVEPOINT balance_probe')
    try {
      // A temporary trigger exercises the balance branch without creating an Auth identity
      // or pretending a sale/receipt business transaction has been posted.
      await client.query('CREATE TEMP TABLE vhir_balance_probe(product_id uuid, warehouse_id uuid, source_type text, quantity_delta numeric(14,3))')
      await client.query('CREATE TRIGGER balance_probe_apply BEFORE INSERT ON vhir_balance_probe FOR EACH ROW EXECUTE FUNCTION public.apply_stock_movement()')
      await client.query("INSERT INTO vhir_balance_probe VALUES ($1,$2,'probe',2)", [fixture.product, fixture.warehouse])
      await client.query("INSERT INTO vhir_balance_probe VALUES ($1,$2,'probe',-1)", [fixture.product, fixture.warehouse])
      const balance = await client.query('SELECT quantity_on_hand FROM public.inventory_balances WHERE product_id=$1 AND warehouse_id=$2', [fixture.product, fixture.warehouse])
      expect(balance.rows[0].quantity_on_hand).toBe('1.000')
      await failure("INSERT INTO vhir_balance_probe VALUES ($1,$2,'probe',-2)", [fixture.product, fixture.warehouse], '23514')
    } finally {
      await client.query('ROLLBACK TO SAVEPOINT balance_probe')
      await client.query('RELEASE SAVEPOINT balance_probe')
    }
  })
  it('rejects unauthorized manual stock adjustment', async () => {
    await failure("INSERT INTO public.stock_movements(product_id,warehouse_id,source_type,quantity_delta,actor_id,reason,idempotency_key) VALUES ($1,$2,'adjustment',1,$3,'count correction',$4)", [fixture.product, fixture.warehouse, randomUUID(), randomUUID()], 'P0001')
  })
  it('rejects invalid approval targets and non-owner decisions', async () => {
    await failure("INSERT INTO public.approval_history(invoice_id,submission_number,event_type,submitted_by,submitted_at) VALUES ($1,1,'submitted',$2,now())", [randomUUID(), randomUUID()], '23503')
    await failure("INSERT INTO public.approval_history(invoice_id,submission_number,event_type,submitted_by,submitted_at,decision_by,decided_at,rejection_reason) VALUES ($1,1,'rejected',$2,now(),$3,now(),'No')", [randomUUID(), randomUUID(), randomUUID()], 'P0001')
  })
  it('makes audit history append-only', async () => {
    const row = await client.query<{ audit_id: string }>("INSERT INTO public.audit_logs(action,entity_type) VALUES ('integration','test') RETURNING audit_id")
    await failure('UPDATE public.audit_logs SET action = $1 WHERE audit_id=$2', ['changed', row.rows[0].audit_id], 'P0001')
    await failure('DELETE FROM public.audit_logs WHERE audit_id=$1', [row.rows[0].audit_id], 'P0001')
  })
  it('rejects invalid notification recipients', async () => {
    await failure("INSERT INTO public.notifications(user_id,notification_type,title,message) VALUES ($1,'approval','Test','Test')", [randomUUID()], '23503')
  })
  it('denies anonymous and unrelated authenticated table access', async () => {
    await client.query('SAVEPOINT role_check')
    await client.query('SET LOCAL ROLE anon')
    let error: { code?: string } | undefined
    try { await client.query('SELECT * FROM public.customers') } catch (caught) { error = caught as { code?: string } }
    expect(error?.code).toBe('42501')
    await client.query('ROLLBACK TO SAVEPOINT role_check')
    await client.query('RELEASE SAVEPOINT role_check')
    await client.query('SAVEPOINT auth_check')
    await client.query('SET LOCAL ROLE authenticated')
    const drafts = await client.query('SELECT * FROM public.draft_inventory')
    expect(drafts.rows).toEqual([])
    await client.query('ROLLBACK TO SAVEPOINT auth_check')
    await client.query('RELEASE SAVEPOINT auth_check')
  })
  it('rolls back failed DDL inside a savepoint', async () => {
    await client.query('SAVEPOINT migration_probe')
    await client.query('CREATE TEMP TABLE vhir_migration_probe(id integer)')
    try { await client.query('SELECT * FROM vhir_migration_probe_missing') } catch { /* expected */ }
    await client.query('ROLLBACK TO SAVEPOINT migration_probe')
    await client.query('RELEASE SAVEPOINT migration_probe')
    const row = await client.query("SELECT to_regclass('pg_temp.vhir_migration_probe') AS table_name")
    expect(row.rows[0].table_name).toBeNull()
  })
  it('holds a transaction-scoped advisory lock through the transaction pooler', async () => {
    const first = await pool!.connect()
    const second = await pool!.connect()
    const key = '72681845517704'
    try {
      await first.query('BEGIN')
      await second.query('BEGIN')
      await first.query(`SELECT pg_advisory_xact_lock(${key})`)
      const blocked = await second.query<{ acquired: boolean }>(`SELECT pg_try_advisory_xact_lock(${key}) AS acquired`)
      expect(blocked.rows[0].acquired).toBe(false)
      await first.query('ROLLBACK')
      const acquired = await second.query<{ acquired: boolean }>(`SELECT pg_try_advisory_xact_lock(${key}) AS acquired`)
      expect(acquired.rows[0].acquired).toBe(true)
    } finally {
      await first.query('ROLLBACK').catch(() => undefined)
      await second.query('ROLLBACK').catch(() => undefined)
      first.release()
      second.release()
    }
  }, 20_000)
  it('serializes concurrent duplicate SKU attempts without retaining data', async () => {
    const first = await pool!.connect()
    const second = await pool!.connect()
    const sku = `concurrent_${randomUUID()}`
    try {
      await first.query('BEGIN')
      await second.query('BEGIN')
      await second.query("SET LOCAL lock_timeout = '750ms'")
      await first.query('INSERT INTO public.products(sku,product_name,selling_price) VALUES ($1,$2,1)', [sku, 'Concurrent'])
      let code: string | undefined
      try { await second.query('INSERT INTO public.products(sku,product_name,selling_price) VALUES ($1,$2,1)', [sku, 'Concurrent']) }
      catch (error) { code = (error as { code?: string }).code }
      expect(code).toBe('55P03')
    } finally {
      await first.query('ROLLBACK').catch(() => undefined)
      await second.query('ROLLBACK').catch(() => undefined)
      first.release()
      second.release()
    }
    const remaining = await client.query('SELECT count(*)::int AS n FROM public.products WHERE sku=$1', [sku])
    expect(remaining.rows[0].n).toBe(0)
  }, 20_000)
})
