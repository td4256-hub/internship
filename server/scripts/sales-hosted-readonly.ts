// Hosted smoke/RLS/privilege checks only. Does not create identities or records.
import request from 'supertest'
import { app } from '../src/app.js'
import { runtimePool, validateRuntimeDatabase, closeRuntimeDatabase } from '../src/config/runtime-database.js'
import { authDependencies } from '../src/auth/dependencies.js'
import { directory, withSalesActor } from '../src/sales/store.js'
const salesPermissions=['customers.read','customers.write','products.read','invoices.read','invoices.write','invoices.submit']
try {
  if (!runtimePool) throw Error('Runtime connection required')
  await validateRuntimeDatabase()
  const health=await request(app).get('/api/v1/health')
  if (health.status!==200) throw Error('Health failed')
  for (const endpoint of ['/auth/me','/users','/customers','/products','/categories','/invoices','/invoices/policy']) {
    if ((await request(app).get('/api/v1'+endpoint)).status!==401) throw Error('Missing bearer accepted')
  }
  for (const endpoint of ['/customers','/invoices','/invoices/00000000-0000-4000-8000-000000000000/submit']) {
    if ((await request(app).post('/api/v1'+endpoint).send({})).status!==401) throw Error('Unauthenticated write accepted')
  }
  const invalid=await request(app).get('/api/v1/auth/me').set('Authorization','Bearer invalid-review-token')
  if (invalid.status!==401) throw Error('Invalid bearer accepted')
  const ownerRows=await runtimePool.query("SELECT user_id FROM public.users JOIN public.roles USING(role_id) WHERE is_active AND role_name='business_owner'")
  if (!ownerRows.rows.length) throw Error('Existing active owner unavailable')
  for (const {user_id} of ownerRows.rows) {
    const owner=await authDependencies.findUser(user_id,null)
    if (!owner || owner.role!=='business_owner' || !salesPermissions.every(p=>owner.permissions.includes(p))) throw Error('Owner permissions incomplete')
    await withSalesActor(user_id, async()=> {
      await directory.customers({search:'',limit:1,offset:0})
      await directory.products({search:'',limit:1,offset:0})
      await directory.categories()
    })
  }
  const client=await runtimePool.connect()
  try {
    await client.query('BEGIN READ ONLY')
    for (const table of ['customers','products','categories','invoices','invoice_items','approval_history']) {
      // Explicitly clear actor even if a prior caller were to misconfigure pooling.
      await client.query("SELECT set_config('vhir.actor_id','',true)")
      if ((await client.query(`SELECT 1 FROM public.${table} LIMIT 1`)).rows.length) throw Error('Actor-free RLS leaked rows')
    }
    await client.query("SELECT set_config('vhir.actor_id','00000000-0000-4000-8000-000000000000',true)")
    const none=await client.query("SELECT public.vhir_sales_permission('invoices.read') AS allowed")
    if (none.rows[0].allowed) throw Error('Unprovisioned actor authorized')
    for (const table of ['payments','supplier_payments','inventory_balances','stock_movements','draft_inventory']) {
      const rights=await client.query("SELECT has_table_privilege(current_user,$1,'INSERT,UPDATE,DELETE,TRUNCATE') AS allowed,has_any_column_privilege(current_user,$1,'INSERT,UPDATE') AS columns",['public.'+table])
      if (rights.rows[0].allowed || rights.rows[0].columns) throw Error('Runtime has prohibited write grants')
    }
    for (const column of ['invoice_number','issued_by','issued_at','payment_status','fulfillment_status','handover_mode']) {
      const right=await client.query("SELECT has_column_privilege(current_user,'public.invoices',$1,'INSERT,UPDATE') AS allowed",[column])
      if (right.rows[0].allowed) throw Error('Runtime can write issuance or downstream fields')
    }
    // Planning checks authorization but never executes a business write.
    for (const sql of [
      'EXPLAIN UPDATE public.invoices SET invoice_number=invoice_number WHERE false',
      'EXPLAIN UPDATE public.inventory_balances SET quantity_on_hand=quantity_on_hand WHERE false',
      'EXPLAIN INSERT INTO public.payments DEFAULT VALUES',
      'EXPLAIN UPDATE public.products SET selling_price=selling_price WHERE false',
    ]) {
      await client.query('SAVEPOINT privilege_probe')
      let code: string | undefined
      try {await client.query(sql)} catch(error) {code=(error as {code?:string}).code}
      await client.query('ROLLBACK TO SAVEPOINT privilege_probe')
      await client.query('RELEASE SAVEPOINT privilege_probe')
      if (code!=='42501') throw Error('Prohibited statement passed privilege planning')
    }
  } finally {await client.query('ROLLBACK');client.release()}
  console.log(JSON.stringify({health:true,missingBearerDenials:10,liveInvalidBearerDenial:true,existingOwnerLookupAndSalesPermissions:true,existingOwnerRlsDirectoryReads:true,actorFreeAndUnprovisionedRlsDenied:true,restrictedRuntimeProhibitedWriteGrants:false,prohibitedWritePlanningDenied:true,hostedTestIdentitiesCreated:0,hostedBusinessRecordsCreated:0,ownerPasswordSignIn:'blocked_pending_credentials',salesLifecycle:'blocked_pending_disposable_target_and_fixture_approval'}))
} catch {
  console.error('Hosted read-only checks failed; credentials and application rows are suppressed')
  process.exitCode=1
} finally {await closeRuntimeDatabase()}
