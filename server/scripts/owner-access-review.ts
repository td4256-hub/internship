// Existing owner only: no identity/business writes; never prints tokens or rows.
import { readFileSync, existsSync } from 'node:fs'
import { parse } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import request from 'supertest'
import { app } from '../src/app.js'
import { env } from '../src/config/env.js'
import { validateRuntimeDatabase, closeRuntimeDatabase } from '../src/config/runtime-database.js'
const secretPath = process.env.OWNER_REVIEW_ENV_PATH
let sessionClient: ReturnType<typeof createClient> | undefined
try {
  if (!secretPath || !existsSync(secretPath)) {
    console.log('BLOCKED: configure an ignored owner-review environment file; no credentials or identity changes were attempted')
    process.exitCode=2
  } else {
    const credentials=parse(readFileSync(secretPath))
    if (!credentials.OWNER_REVIEW_EMAIL || !credentials.OWNER_REVIEW_PASSWORD || !env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) throw Error('Missing configuration')
    await validateRuntimeDatabase()
    sessionClient=createClient(env.SUPABASE_URL,env.SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
    const signed=await sessionClient.auth.signInWithPassword({email:credentials.OWNER_REVIEW_EMAIL,password:credentials.OWNER_REVIEW_PASSWORD})
    if (signed.error || !signed.data.session) throw Error('Owner sign-in failed')
    const bearer=signed.data.session.access_token
    const me=await request(app).get('/api/v1/auth/me').set('Authorization','Bearer '+bearer)
    const required=['users.read','users.create','users.manage','customers.read','customers.write','products.read','invoices.read','invoices.write','invoices.submit']
    if (me.status!==200 || me.body.data.id!==signed.data.session.user.id || me.body.data.role!=='business_owner' || !required.every(permission=>me.body.data.permissions?.includes(permission))) throw Error('Owner identity, role or permissions failed')
    for (const endpoint of ['/users','/customers?limit=1','/products?limit=1','/invoices?limit=1','/invoices/policy']) {
      const response=await request(app).get('/api/v1'+endpoint).set('Authorization','Bearer '+bearer)
      if (response.status!==200) throw Error('Authenticated API check failed')
    }
    const refreshed=await sessionClient.auth.refreshSession()
    if (refreshed.error || !refreshed.data.session) throw Error('Session refresh failed')
    const freshMe=await request(app).get('/api/v1/auth/me').set('Authorization','Bearer '+refreshed.data.session.access_token)
    if (freshMe.status!==200 || freshMe.body.data.id!==signed.data.session.user.id || freshMe.body.data.role!=='business_owner' || !required.every(permission=>freshMe.body.data.permissions?.includes(permission))) throw Error('Refreshed session API check failed')
    const logout=await sessionClient.auth.signOut({scope:'local'})
    if (logout.error || (await sessionClient.auth.getSession()).data.session) throw Error('Review session sign-out failed')
    console.log(JSON.stringify({ownerPasswordSignIn:true,liveBearerVerification:true,ownerIdentityMatched:true,ownerRoleVerified:true,requiredPermissionsVerified:required.length,activeOwnerLookup:true,usersAndSalesReadAPIs:true,sessionRefresh:true,reviewSessionSignOut:true,businessRecordsWritten:false,browserWalkthrough:false}))
  }
} catch {
  console.error('Owner access review failed; credentials, tokens and response bodies are suppressed')
  process.exitCode=1
} finally {
  // Only the session created by this script is ended; existing sessions remain.
  if (sessionClient && (await sessionClient.auth.getSession()).data.session) await sessionClient.auth.signOut({scope:'local'})
  await closeRuntimeDatabase()
}
