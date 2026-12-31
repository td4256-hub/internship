// Exact maximum privileges for the existing login, including inherited grants.
export const runtimeGrants: Record<string, { select?: boolean; insert?: string[]; update?: string[]; delete?: boolean }> = {
  users: { select: true, insert: ['user_id','role_id','full_name'], update: ['role_id','full_name','is_active'] },
  roles: { select: true }, permissions: { select: true }, role_permissions: { select: true },
  customers: { select: true, insert: ['customer_name','email','phone','billing_address','is_active'], update: ['customer_name','email','phone','billing_address','is_active'] },
  categories: { select: true }, products: { select: true },
  invoices: { select: true,
    insert: ['customer_id','invoice_date','due_date','discount_percent','demo_tax_percent','subtotal','discount_amount','tax_amount','created_by'],
    update: ['customer_id','invoice_date','due_date','discount_percent','demo_tax_percent','subtotal','discount_amount','tax_amount','revision','invoice_status','approval_status','submitted_by','submitted_at'] },
  invoice_items: { select: true, insert: ['invoice_id','product_id','quantity','unit_price'], delete: true },
  approval_history: { select: true, insert: ['invoice_id','submission_number','event_type','submitted_by','submitted_at'] },
  payments: { select: true },
  invoice_outstanding: { select: true },
}
export interface RuntimePrivilege { table: string; column: string; operation: string; allowed: boolean; owned: boolean; rls: boolean; kind?: string; security_invoker?: boolean }
export function hasExcessRuntimePrivileges(rows: RuntimePrivilege[]) {
  return rows.some(row => {
    const protectedView = row.kind === 'v' && row.security_invoker === true && row.operation === 'SELECT' && row.table === 'invoice_outstanding'
    if (row.owned || (!row.rls && row.allowed && !protectedView)) return true
    if (!row.allowed) return false
    const grant = runtimeGrants[row.table]
    if (row.operation === 'SELECT') return !grant?.select
    if (row.operation === 'DELETE') return !grant?.delete
    if (row.operation === 'INSERT' || row.operation === 'UPDATE') return !grant?.[row.operation === 'INSERT' ? 'insert' : 'update']?.includes(row.column)
    return true
  })
}
export const runtimePrivilegeQuery = `SELECT c.relname AS table, a.attname AS column, op.operation,
  c.relkind AS kind, coalesce('security_invoker=true' = ANY(c.reloptions), false) AS security_invoker,
  CASE WHEN op.operation IN ('DELETE','TRUNCATE','REFERENCES','TRIGGER')
    THEN has_table_privilege(current_user,c.oid,op.operation)
    ELSE has_column_privilege(current_user,c.oid,a.attnum,op.operation) END AS allowed,
  pg_has_role(current_user,c.relowner,'USAGE') AS owned, c.relrowsecurity AS rls
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
  CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) AS op(operation)
  WHERE n.nspname='public' AND c.relkind IN ('r','v')`
