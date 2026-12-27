import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import request from 'supertest'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { checkSchema } from '../src/utils/schema-check.js'
import { app } from '../src/app.js'
import { authDependencies } from '../src/auth/dependencies.js'
import { hasExcessRuntimePrivileges, runtimePrivilegeQuery } from '../src/config/runtime-privileges.js'

// This harness is deliberately fixed to localhost. It cannot target Supabase.
// auth.users here is an empty local compatibility table, never Supabase Auth.
const state = vi.hoisted(() => ({ client: null as PoolClient | null, failLines: false }))
vi.mock('../src/config/runtime-database.js', () => {
  const db = {
    async query(sql: string, args?: unknown[]) {
      const client = state.client!
      if (sql.startsWith('BEGIN')) return client.query('SAVEPOINT api_transaction')
      if (sql === 'COMMIT') return client.query('RELEASE SAVEPOINT api_transaction')
      if (sql === 'ROLLBACK') {
        await client.query('ROLLBACK TO SAVEPOINT api_transaction')
        return client.query('RELEASE SAVEPOINT api_transaction')
      }
      const result = await client.query(sql, args)
      if (state.failLines && sql.startsWith('INSERT INTO public.invoice_items')) throw Error('Injected failure after line write')
      return result
    },
    async connect() { return { query: db.query, release() {} } },
  }
  return { runtimePool: db }
})
const pool = new Pool({host:'127.0.0.1', port:55434, user:'postgres', database:'postgres'})
const salesId = randomUUID(), ownerId = randomUUID(), inactiveId = randomUUID(), otherId = randomUUID()
const products = [randomUUID(),randomUUID(),randomUUID()]
let invoice: string, customer: string
let revision = 1
const body = () => ({customer_id:customer,invoice_date:'2026-12-20',discount_percent:'0',demo_tax_percent:'0',items:products.map((product_id,i)=>({product_id,quantity:[3,2,1][i]}))})
function api(method: 'get'|'post'|'patch', path: string, actor = salesId) {
  return request(app)[method]('/api/v1/'+path).set('Authorization','Bearer '+actor)
}
beforeAll(async () => {
  const client = await pool.connect(); state.client = client
  await client.query('BEGIN')
  for (const [id,role,active] of [[salesId,'sales_billing_staff',true],[ownerId,'business_owner',true],[inactiveId,'sales_billing_staff',false],[otherId,'finance_staff',true]] as const) {
    await client.query('INSERT INTO auth.users(id) VALUES ($1)',[id])
    await client.query('INSERT INTO public.users(user_id,role_id,full_name,is_active) SELECT $1,role_id,$2::text,$3 FROM public.roles WHERE role_name=$2::text',[id,role,active])
  }
  for (const [i,id] of products.entries()) await client.query('INSERT INTO public.products(product_id,sku,product_name,selling_price) VALUES ($1,$2,$3,$4)',[id,'isolated-'+id,'Product '+i,[100,250,200][i]])
  await client.query('SET LOCAL ROLE sales_isolated')
  vi.spyOn(authDependencies,'verify').mockImplementation(async token => ({id:token,email:null}))
})
afterAll(async () => {
  vi.restoreAllMocks()
  if (state.client) {await state.client.query('ROLLBACK');state.client.release()}
  const rows = await pool.query('SELECT count(*)::int AS n FROM public.products WHERE product_id=ANY($1::uuid[])',[products])
  expect(rows.rows[0].n).toBe(0)
  await pool.end()
})
it('verifies the full 14-migration schema, RLS, constraints and column grants',async()=>{ await checkSchema(pool) })
it('matches the exact restricted grant inventory and denies actor-free reads',async()=>{
  const grants = await state.client!.query(runtimePrivilegeQuery)
  expect(hasExcessRuntimePrivileges(grants.rows)).toBe(false)
  expect((await state.client!.query('SELECT * FROM public.customers')).rows).toEqual([])
})
it('denies unauthenticated, inactive and unrelated accounts',async()=>{
  await request(app).get('/api/v1/products').expect(401)
  await api('get','products',inactiveId).expect(403)
  await api('get','products',otherId).expect(403)
})
it('creates and edits a customer, searches the goods catalogue and rejects caller-selected prices',async()=>{
  const result = await api('post','customers').send({customer_name:'Isolated customer',email:'sales@example.test'}).expect(201)
  customer=result.body.data.customer_id
  await api('patch','customers/'+customer).send({phone:'+91 9876543210'}).expect(200)
  expect((await api('get','customers/'+customer).expect(200)).body.data.phone).toBe('+91 9876543210')
  const catalogue=await api('get','products?search=isolated-').expect(200)
  expect(catalogue.body.data.rows).toHaveLength(3)
  await api('post','invoices').send({...body(),unit_price:1}).expect(400)
})
it('creates an unnumbered exact-price draft, edits, reloads and persists it',async()=>{
  const result = await api('post','invoices').send(body()).expect(201)
  invoice=result.body.data.invoice_id
  expect(result.body.data.grand_total).toBe('1000.00')
  expect(result.body.data.invoice_number).toBeNull()
  const edited=await api('patch','invoices/'+invoice).send({...body(),revision}).expect(200)
  revision=edited.body.data.revision
  expect(revision).toBe(2)
  const refreshed=await api('get','invoices/'+invoice).expect(200)
  expect(refreshed.body.data.items).toHaveLength(3)
  expect(refreshed.body.data.grand_total).toBe('1000.00')
  // Actor is transaction-local: it is reset at every API savepoint release by
  // the next request, and the outer harness always rolls back at suite teardown.
})
it('rejects stale edits and rolls back invoice and line writes on failure',async()=>{
  await api('patch','invoices/'+invoice).send({...body(),revision:1}).expect(409)
  const before=await api('get','invoices').expect(200)
  state.failLines=true
  try {await api('post','invoices').send(body()).expect(503)} finally {state.failLines=false}
  const after=await api('get','invoices').expect(200)
  expect(after.body.data.rows).toHaveLength(before.body.data.rows.length)
})
it('submits once, gives the owner visibility and locks edits',async()=>{
  const submitted=await api('post','invoices/'+invoice+'/submit').send({revision}).expect(200)
  revision=submitted.body.data.revision
  expect(submitted.body.data.invoice_status).toBe('submitted')
  expect(submitted.body.data.approval_status).toBe('pending')
  await api('post','invoices/'+invoice+'/submit').send({revision}).expect(409)
  await api('patch','invoices/'+invoice).send({...body(),revision}).expect(409)
  expect((await api('get','invoices/'+invoice,ownerId).expect(200)).body.data.invoice_id).toBe(invoice)
  expect((await state.client!.query('SELECT event_type FROM public.approval_history WHERE invoice_id=$1',[invoice])).rows).toEqual([{event_type:'submitted'}])
})
async function denied(sql:string,args:unknown[]=[]) {
  await state.client!.query('SAVEPOINT denied_probe')
  let error: unknown
  try {const result=await state.client!.query(sql,args); if (result.rowCount===0 && /^(UPDATE|DELETE)/.test(sql)) error=Error('RLS denied row visibility')} catch(caught) {error=caught}
  await state.client!.query('ROLLBACK TO SAVEPOINT denied_probe')
  await state.client!.query('RELEASE SAVEPOINT denied_probe')
  expect(error).toBeDefined()
}
it('denies direct approvals, issue numbers, payment writes, product writes and inventory changes',async()=>{
  await denied("UPDATE public.invoices SET invoice_status='approved',approval_status='approved',revision=revision+1 WHERE invoice_id=$1 RETURNING *",[invoice])
  await denied("UPDATE public.invoices SET invoice_number='BAD',issued_by=$2 WHERE invoice_id=$1",[invoice,salesId])
  await denied('UPDATE public.products SET selling_price=1 WHERE product_id=$1',[products[0]])
  await denied('INSERT INTO public.payments(invoice_id,amount,idempotency_key,recorded_by) VALUES ($1,1,$2,$3)',[invoice,randomUUID(),salesId])
  await denied('UPDATE public.inventory_balances SET quantity_on_hand=100')
  await denied("INSERT INTO public.approval_history(invoice_id,submission_number,event_type,submitted_by,submitted_at,decision_by,decided_at) VALUES ($1,1,'approved',$2,now(),$2,now())",[invoice,salesId])
})
it('retains downstream statuses and creates no inventory or payment side effects',async()=>{
  await state.client!.query('RESET ROLE')
  for (const table of ['payments','stock_movements','inventory_balances','draft_inventory']) {
    expect((await state.client!.query(`SELECT count(*)::int AS n FROM public.${table}`)).rows[0].n).toBe(0)
  }
  const row=(await state.client!.query('SELECT invoice_number,payment_status,fulfillment_status,issued_at FROM public.invoices WHERE invoice_id=$1',[invoice])).rows[0]
  expect(row).toEqual({invoice_number:null,payment_status:'unpaid',fulfillment_status:'pending',issued_at:null})
  await denied('UPDATE public.products SET is_stock_item=false WHERE product_id=$1',[products[0]])
  await state.client!.query('SET LOCAL ROLE sales_isolated')
})

it.runIf(Boolean(process.env.NEWMAN_BIN))('passes the 19 product-only Postman checks against real PostgreSQL and RLS', async () => {
  const server = app.listen(0, '127.0.0.1')
  try {
    if (!server.listening) await new Promise<void>(resolve => server.once('listening',resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw Error('No local test listener')
    const result = await promisify(execFile)(process.env.NEWMAN_BIN!, ['run',
      fileURLToPath(new URL('../../docs/api/Sales.postman_collection.json',import.meta.url)),
      '--environment',fileURLToPath(new URL('../../docs/api/Sales.postman_environment.json',import.meta.url)),
      '--env-var','baseUrl=http://127.0.0.1:'+address.port+'/api/v1',
      '--env-var','token='+salesId,
      ...products.flatMap((id,i)=>['--env-var', 'product'+(i+1)+'='+id]),
      '--reporters','cli','--bail'], {timeout:45000})
    expect(result.stdout).toMatch(/assertions/) // Newman exits nonzero for any failed assertion.
    console.log(result.stdout.slice(result.stdout.lastIndexOf('┌')))
  } finally {await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()))}
},60000)

it('clears the actor across actual restricted-login transactions and pooled reuse', async () => {
  const restricted = new Pool({host:'127.0.0.1',port:55434,user:'sales_isolated',database:'postgres',max:1})
  try {
    await restricted.query('BEGIN')
    await restricted.query("SELECT set_config('vhir.actor_id',$1,true)",[salesId])
    await restricted.query('COMMIT')
    const result=await restricted.query("SELECT nullif(current_setting('vhir.actor_id',true),'') AS actor")
    expect(result.rows[0].actor).toBeNull()
    expect((await restricted.query('SELECT * FROM public.customers')).rows).toEqual([])
  } finally {await restricted.end()}
})
