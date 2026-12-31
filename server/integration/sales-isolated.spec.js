import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { Pool } from 'pg'
import request from 'supertest'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import express from 'express'
import { checkSchema } from '../src/utils/schema-check.js'
import { app } from '../src/app.js'
import { authDependencies } from '../src/auth/dependencies.js'
import { hasExcessRuntimePrivileges, runtimePrivilegeQuery } from '../src/config/runtime-privileges.js'

// This harness is deliberately fixed to localhost. It cannot target Supabase.
// auth.users here is an empty local compatibility table, never Supabase Auth.
const state = vi.hoisted(() => ({ client: null, failLines: false }))
vi.mock('../src/config/runtime-database.js', () => {
  const db = {
    async query(sql, args) {
      const client = state.client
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
let invoice, customer
let revision = 1
const body = () => ({customer_id:customer,invoice_date:'2026-12-20',discount_percent:'0',demo_tax_percent:'0',items:products.map((product_id,i)=>({product_id,quantity:[3,2,1][i]}))})
function api(method, path, actor = salesId) {
  return request(app)[method]('/api/v1/'+path).set('Authorization','Bearer '+actor)
}
beforeAll(async () => {
  const client = await pool.connect(); state.client = client
  await client.query('BEGIN')
  for (const [id,role,active] of [[salesId,'sales_billing_staff',true],[ownerId,'business_owner',true],[inactiveId,'sales_billing_staff',false],[otherId,'finance_staff',true]]) {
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
it('verifies the full local migration schema, RLS, constraints and column grants',async()=>{ await checkSchema(pool) })
it('matches the exact restricted grant inventory and denies actor-free reads',async()=>{
  const grants = await state.client.query(runtimePrivilegeQuery)
  expect(hasExcessRuntimePrivileges(grants.rows)).toBe(false)
  expect((await state.client.query('SELECT * FROM public.customers')).rows).toEqual([])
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
  expect((await state.client.query('SELECT event_type FROM public.approval_history WHERE invoice_id=$1',[invoice])).rows).toEqual([{event_type:'submitted'}])
})
async function denied(sql,args=[]) {
  await state.client.query('SAVEPOINT denied_probe')
  let error
  try {const result=await state.client.query(sql,args); if (result.rowCount===0 && /^(UPDATE|DELETE)/.test(sql)) error=Error('RLS denied row visibility')} catch(caught) {error=caught}
  await state.client.query('ROLLBACK TO SAVEPOINT denied_probe')
  await state.client.query('RELEASE SAVEPOINT denied_probe')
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
it('edits and resubmits the same invoice after a simulated owner rejection', async () => {
  // Simulate Module 2's decision boundary under the isolated superuser only.
  await state.client.query('RESET ROLE')
  await state.client.query("INSERT INTO public.approval_history(invoice_id,submission_number,event_type,submitted_by,submitted_at,decision_by,decided_at,rejection_reason) SELECT h.invoice_id,h.submission_number,'rejected',h.submitted_by,h.submitted_at,$2,now(),'Correct quantities' FROM public.approval_history h WHERE h.invoice_id=$1 AND h.event_type='submitted' ORDER BY h.submission_number DESC LIMIT 1",[invoice,ownerId])
  await state.client.query("UPDATE public.invoices SET invoice_status='draft',approval_status='not_submitted',revision=revision+1 WHERE invoice_id=$1",[invoice])
  await state.client.query('SET LOCAL ROLE sales_isolated')
  const returned=await api('get','invoices/'+invoice).expect(200)
  expect(returned.body.data.rejection_reason).toBe('Correct quantities')
  const edited=await api('patch','invoices/'+invoice).send({...body(),revision:returned.body.data.revision}).expect(200)
  const resubmitted=await api('post','invoices/'+invoice+'/submit').send({revision:edited.body.data.revision}).expect(200)
  expect(resubmitted.body.data.invoice_id).toBe(invoice)
  expect(resubmitted.body.data.rejection_reason).toBe('Correct quantities')
  await state.client.query('RESET ROLE')
  const events=await state.client.query('SELECT submission_number,event_type FROM public.approval_history WHERE invoice_id=$1 ORDER BY submission_number,event_type',[invoice])
  expect(events.rows).toEqual([{submission_number:1,event_type:'rejected'},{submission_number:1,event_type:'submitted'},{submission_number:2,event_type:'submitted'}])
  expect((await state.client.query('SELECT count(*)::int AS n FROM public.invoices WHERE invoice_id=$1',[invoice])).rows[0].n).toBe(1)
  await state.client.query('SET LOCAL ROLE sales_isolated')
})
it('retains downstream statuses and creates no inventory or payment side effects',async()=>{
  await state.client.query('RESET ROLE')
  for (const table of ['payments','stock_movements','inventory_balances','draft_inventory']) {
    expect((await state.client.query(`SELECT count(*)::int AS n FROM public.${table}`)).rows[0].n).toBe(0)
  }
  const row=(await state.client.query('SELECT invoice_number,payment_status,fulfillment_status,issued_at FROM public.invoices WHERE invoice_id=$1',[invoice])).rows[0]
  expect(row).toEqual({invoice_number:null,payment_status:'unpaid',fulfillment_status:'pending',issued_at:null})
  await denied('UPDATE public.products SET is_stock_item=false WHERE product_id=$1',[products[0]])
  await state.client.query('SET LOCAL ROLE sales_isolated')
})

it.runIf(Boolean(process.env.NEWMAN_BIN))('passes the 19 product-only Postman checks against real PostgreSQL and RLS', async () => {
  const server = app.listen(0, '127.0.0.1')
  try {
    if (!server.listening) await new Promise(resolve => server.once('listening',resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw Error('No local test listener')
    const result = await promisify(execFile)(process.env.NEWMAN_BIN, ['run',
      fileURLToPath(new URL('../../docs/api/Sales.postman_collection.json',import.meta.url)),
      '--environment',fileURLToPath(new URL('../../docs/api/Sales.postman_environment.json',import.meta.url)),
      '--env-var','baseUrl=http://127.0.0.1:'+address.port+'/api/v1',
      '--env-var','token='+salesId,
      ...products.flatMap((id,i)=>['--env-var', 'product'+(i+1)+'='+id]),
      '--reporters','cli','--bail'], {timeout:45000})
    expect(result.stdout).toMatch(/assertions/) // Newman exits nonzero for any failed assertion.
    console.log(result.stdout.slice(result.stdout.lastIndexOf('┌')))
  } finally {await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()))}
},60000)

it.runIf(Boolean(process.env.PLAYWRIGHT_MODULE && process.env.BROWSER_BIN))('runs the built Sales UI against isolated PostgreSQL with synthetic Auth', async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE)
  const dist = resolve('../client/dist')
  const web = express()
  web.use(app)
  web.use(express.static(dist))
  web.use((_req,res) => res.sendFile(resolve(dist,'index.html')))
  const server = web.listen(0,'127.0.0.1')
  if (!server.listening) await new Promise(done => server.once('listening',done))
  const address=server.address()
  if (!address || typeof address === 'string') throw Error('No browser listener')
  const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_BIN,args:['--no-sandbox']})
  try {
    const context=await browser.newContext({viewport:{width:1360,height:800}})
    const page=await context.newPage()
    page.on('dialog',dialog => dialog.accept())
    await page.route('**/auth/v1/**',route => {
      const path=new URL(route.request().url()).pathname
      const user={id:salesId,aud:'authenticated',role:'authenticated',email:'sales@example.test',app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:new Date().toISOString()}
      if(path.endsWith('/token')) return route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},json:{access_token:salesId,refresh_token:randomUUID(),token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user}})
      return route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},json:{}})
    })
    const base='http://127.0.0.1:'+address.port
    await page.goto(base+'/sign-in')
    await page.getByRole('textbox',{name:'Email'}).fill('sales@example.test')
    await page.getByLabel('Password').fill('synthetic-password')
    await page.getByRole('button',{name:'Sign in'}).click()
    await page.getByRole('link',{name:'Sales and billing'}).waitFor()
    await page.getByRole('link',{name:'Sales and billing'}).click()
    const browserCustomer='Browser JS customer'
    await page.getByRole('button',{name:/Add customer/}).click()
    await page.getByLabel('Customer name').fill(browserCustomer)
    await page.getByLabel('Email').fill('browser@example.test')
    await page.getByRole('button',{name:'Save customer'}).click()
    await page.getByText('Customer saved.').waitFor()
    await page.getByRole('button',{name:'Edit customer'}).click()
    await page.getByLabel('Phone').fill('+91 9876543211')
    await page.getByRole('button',{name:'Save customer'}).click()
    await page.getByText('Customer saved.').waitFor()
    await page.getByRole('button',{name:'Invoices'}).click()
    await page.getByRole('button',{name:/Create invoice/}).click()
    await page.getByRole('button',{name:'Select customer'}).click()
    await page.getByRole('row').filter({hasText:browserCustomer}).getByRole('button',{name:'Select'}).click()
    await page.getByRole('button',{name:/Add products/}).click()
    await page.getByRole('row').filter({hasText:'Product 0'}).getByRole('button',{name:'Select'}).click()
    await page.getByRole('row').filter({hasText:'Product 1'}).getByRole('button',{name:'Select'}).click()
    await page.getByRole('button',{name:'Done'}).click()
    await page.getByLabel('Quantity for Product 0').fill('3')
    await page.getByLabel('Quantity for Product 1').fill('2')
    await page.getByRole('button',{name:'Save draft and preview'}).click()
    await page.getByRole('heading',{name:'Invoice preview'}).waitFor()
    if (!(await page.locator('main').innerText()).includes('800.00')) throw Error('Browser preview total mismatch')
    mkdirSync(resolve('../docs/integration/screenshots'),{recursive:true})
    await page.screenshot({path:resolve('../docs/integration/screenshots/repository-javascript-draft.png')})
    await page.reload()
    await page.getByRole('button',{name:'Invoices'}).click()
    await page.getByRole('row').filter({hasText:browserCustomer}).filter({hasText:'draft'}).first().getByRole('button',{name:'View'}).click()
    await page.getByRole('button',{name:'Edit draft'}).click()
    await page.getByLabel('Quantity for Product 0').fill('4')
    await page.getByRole('button',{name:'Save draft and preview'}).click()
    await page.getByRole('heading',{name:'Invoice preview'}).waitFor()
    if (!(await page.locator('main').innerText()).includes('900.00')) throw Error('Browser edited total mismatch')
    await page.getByRole('button',{name:'Submit for approval'}).click()
    await page.getByText('Submitted for owner approval.').waitFor()
    if (await page.getByRole('button',{name:'Edit draft'}).count()) throw Error('Submitted invoice remains editable')
    await page.setViewportSize({width:390,height:844})
    if (await page.getByRole('button',{name:'Invoices',exact:true}).evaluate(el => el.ownerDocument.defaultView.getComputedStyle(el).whiteSpace) !== 'nowrap') throw Error('Mobile Sales navigation wraps')
    await page.screenshot({path:resolve('../docs/integration/screenshots/repository-javascript-submitted-mobile.png'),fullPage:true})
    await page.getByRole('button',{name:'Sign out'}).click()
    await page.getByRole('heading',{name:'Sign in'}).waitFor()
    const ownerContext=await browser.newContext({viewport:{width:390,height:844}})
    const owner=await ownerContext.newPage()
    await owner.route('**/auth/v1/**',route => {
      const path=new URL(route.request().url()).pathname
      const user={id:ownerId,aud:'authenticated',role:'authenticated',email:'owner@example.test',app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:new Date().toISOString()}
      if(path.endsWith('/token')) return route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},json:{access_token:ownerId,refresh_token:randomUUID(),token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user}})
      return route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},json:{}})
    })
    await owner.goto(base+'/sign-in')
    await owner.getByRole('textbox',{name:'Email'}).fill('owner@example.test')
    await owner.getByLabel('Password').fill('synthetic-password')
    await owner.getByRole('button',{name:'Sign in'}).click()
    await owner.getByRole('link',{name:'Sales and billing'}).click()
    await owner.getByRole('button',{name:'Invoices'}).click()
    await owner.getByRole('row').filter({hasText:browserCustomer}).filter({hasText:'submitted'}).first().waitFor()
    await owner.getByRole('button',{name:'Sign out'}).click()
    await owner.getByRole('heading',{name:'Sign in'}).waitFor()
    await ownerContext.close()
    const financeContext=await browser.newContext({viewport:{width:1360,height:800}})
    const finance=await financeContext.newPage()
    await finance.route('**/auth/v1/**',route => {
      const path=new URL(route.request().url()).pathname
      const user={id:otherId,aud:'authenticated',role:'authenticated',email:'finance@example.test',app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:new Date().toISOString()}
      if(path.endsWith('/token')) return route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},json:{access_token:otherId,refresh_token:randomUUID(),token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user}})
      return route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},json:{}})
    })
    await finance.goto(base+'/sign-in')
    await finance.getByRole('textbox',{name:'Email'}).fill('finance@example.test')
    await finance.getByLabel('Password').fill('synthetic-password')
    await finance.getByRole('button',{name:'Sign in'}).click()
    await finance.getByRole('link',{name:'Finance'}).click()
    await finance.getByRole('heading',{name:'Finance overview'}).waitFor()
    await finance.screenshot({path:resolve('../docs/integration/screenshots/repository-javascript-finance.png')})
    await financeContext.close()
    await state.client.query('RESET ROLE')
    const browserInvoice=await state.client.query('SELECT i.invoice_id FROM public.invoices i JOIN public.customers c USING(customer_id) WHERE c.customer_name=$1',[browserCustomer])
    expect(browserInvoice.rows).toHaveLength(1)
    const browserInvoiceId=browserInvoice.rows[0].invoice_id
    await state.client.query("INSERT INTO public.approval_history(invoice_id,submission_number,event_type,submitted_by,submitted_at,decision_by,decided_at,rejection_reason) SELECT h.invoice_id,h.submission_number,'rejected',h.submitted_by,h.submitted_at,$2,now(),'Correct browser quantity' FROM public.approval_history h WHERE h.invoice_id=$1 AND h.event_type='submitted' ORDER BY h.submission_number DESC LIMIT 1",[browserInvoiceId,ownerId])
    await state.client.query("UPDATE public.invoices SET invoice_status='draft',approval_status='not_submitted',revision=revision+1 WHERE invoice_id=$1",[browserInvoiceId])
    await state.client.query('SET LOCAL ROLE sales_isolated')
    await page.getByRole('textbox',{name:'Email'}).fill('sales@example.test')
    await page.getByLabel('Password').fill('synthetic-password')
    await page.getByRole('button',{name:'Sign in'}).click()
    await page.getByRole('link',{name:'Sales and billing'}).click()
    await page.getByRole('button',{name:'Invoices'}).click()
    await page.getByRole('row').filter({hasText:browserCustomer}).filter({hasText:'draft'}).first().getByRole('button',{name:'View'}).click()
    await page.getByText('Previous rejection: Correct browser quantity').waitFor()
    await page.getByRole('button',{name:'Edit draft'}).click()
    await page.getByLabel('Quantity for Product 1').fill('3')
    await page.getByRole('button',{name:'Save draft and preview'}).click()
    await page.getByRole('button',{name:'Submit for approval'}).click()
    await page.getByText('Submitted for owner approval.').waitFor()
    await page.screenshot({path:resolve('../docs/integration/screenshots/repository-javascript-resubmitted.png')})
    await page.getByRole('button',{name:'Sign out'}).click()
    await page.getByRole('heading',{name:'Sign in'}).waitFor()
    await context.close()
  } finally {
    await browser.close()
    await new Promise((done,reject)=>server.close(error=>error?reject(error):done()))
  }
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
