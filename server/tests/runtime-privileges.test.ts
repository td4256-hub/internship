import { expect, it } from 'vitest'
import { hasExcessRuntimePrivileges as excess, type RuntimePrivilege } from '../src/config/runtime-privileges.js'
const row = (table: string, column: string, operation: string): RuntimePrivilege => ({ table, column, operation, allowed: true, owned: false, rls: true })
it('allows only the reviewed column grants for sales and the auth foundation', () => {
  expect(excess([row('invoices','invoice_status','UPDATE'),row('users','full_name','UPDATE'),row('invoice_items','invoice_id','DELETE')])).toBe(false)
  for (const probe of [row('invoices','invoice_number','UPDATE'),row('invoices','issued_by','UPDATE'),row('products','selling_price','UPDATE'),row('payments','amount','INSERT'),row('stock_movements','quantity_delta','INSERT'),row('users','user_id','UPDATE'),row('customers','customer_id','INSERT'),row('invoices','invoice_id','TRUNCATE')]) expect(excess([probe])).toBe(true)
})
it('rejects inherited ownership and disabled RLS', () => {
  expect(excess([{...row('customers','customer_name','SELECT'),owned:true}])).toBe(true)
  expect(excess([{...row('customers','customer_name','SELECT'),rls:false}])).toBe(true)
})
it('allows only the reviewed invoker-rights finance view', () => {
  const view = { ...row('invoice_outstanding', 'invoice_id', 'SELECT'), kind: 'v', rls: false, security_invoker: true }
  expect(excess([view])).toBe(false)
  expect(excess([{ ...view, security_invoker: false }])).toBe(true)
  expect(excess([{ ...view, table: 'supplier_outstanding' }])).toBe(true)
  expect(excess([{ ...view, operation: 'UPDATE' }])).toBe(true)
})
