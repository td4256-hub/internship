import { one, page } from './store.js'
const select =
  "SELECT i.*,i.invoice_date::text AS date_text,i.due_date::text AS due_text,c.customer_name,c.billing_address,c.email,c.phone,c.is_active,(SELECT rejection_reason FROM public.approval_history h WHERE h.invoice_id=i.invoice_id AND event_type='rejected' ORDER BY submission_number DESC LIMIT 1) AS rejection_reason FROM public.invoices i JOIN public.customers c USING(customer_id)"
const lock = ' FOR UPDATE OF i'
export async function detail(db, id, writing = false) {
  const row = await one(
    db,
    select + ' WHERE i.invoice_id=$1' + (writing ? lock : ''),
    [id],
  )
  const { rows } = await db.query(
    'SELECT l.*,p.sku,p.product_name,p.unit FROM public.invoice_items l LEFT JOIN public.products p USING(product_id) WHERE l.invoice_id=$1 ORDER BY l.invoice_item_id',
    [id],
  )
  return { ...row, items: rows }
}

export const customer = (db, id) => one(db, 'SELECT customer_name,email,phone,billing_address,is_active FROM public.customers WHERE customer_id=$1', [id])
export const products = async (db, ids) => (await db.query('SELECT product_id,selling_price,is_active FROM public.products WHERE product_id=ANY($1::uuid[]) ORDER BY product_id',[ids])).rows
export function save(db,args,id,actor) {
  return id ? one(db,
    'UPDATE public.invoices SET customer_id=$1,invoice_date=$2,due_date=$3,discount_percent=$4,demo_tax_percent=$5,subtotal=$6,discount_amount=$7,tax_amount=$8,revision=revision+1 WHERE invoice_id=$9 RETURNING invoice_id', [...args,id])
    : one(db, 'INSERT INTO public.invoices(customer_id,invoice_date,due_date,discount_percent,demo_tax_percent,subtotal,discount_amount,tax_amount,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING invoice_id',[...args,actor])
}
export async function replaceItems(db,id,items,replace) {
  if (replace) await db.query('DELETE FROM public.invoice_items WHERE invoice_id=$1',[id])
  await db.query('INSERT INTO public.invoice_items(invoice_id,product_id,quantity,unit_price) SELECT $1,product_id,quantity,unit_price FROM jsonb_to_recordset($2::jsonb) AS l(product_id uuid,quantity numeric,unit_price numeric)',[id,JSON.stringify(items)])
}
export async function submit(db,id,actor) {
  await one(db,"UPDATE public.invoices SET invoice_status='submitted',approval_status='pending',submitted_by=$2,submitted_at=now(),revision=revision+1 WHERE invoice_id=$1 RETURNING invoice_id",[id,actor])
  await one(db,"INSERT INTO public.approval_history(invoice_id,submission_number,event_type,submitted_by,submitted_at) SELECT i.invoice_id,1+coalesce((SELECT max(submission_number) FROM public.approval_history WHERE invoice_id=$1),0),'submitted',i.submitted_by,i.submitted_at FROM public.invoices i WHERE i.invoice_id=$1 RETURNING approval_history_id",[id])
}
export function list(q) {
  const order = {newest:'i.invoice_date DESC,i.created_at DESC',oldest:'i.invoice_date,i.created_at',total:'i.grand_total DESC'}[q.sort]
  return page(select + " WHERE strpos(lower(concat_ws(' ',c.customer_name,i.invoice_number,i.invoice_id::text)),lower($1))>0 AND ($2::text IS NULL OR i.invoice_status=$2) AND ($3::text IS NULL OR i.approval_status=$3) AND ($4::date IS NULL OR i.invoice_date>=$4) AND ($5::date IS NULL OR i.invoice_date<=$5) ORDER BY " + order + ',i.invoice_id',[q.search,q.status,q.approval,q.from,q.to],q)
}
