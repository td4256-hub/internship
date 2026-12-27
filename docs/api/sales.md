# Sales and billing

Open /sales from the protected home page. The browser uses the existing Supabase session and API base. Follow README onboarding, use npm ci, then npm run dev. Keep all environment files local. The base still compiles TypeScript. The two allowJs settings include this module in that build. Preserve the app and route imports when migrating.

## Proposed contract for review

Every route starts with /api/v1 and requires a bearer token. Successful JSON contains data. Lists return data.rows and data.more with search, limit (1–100, default 15) and offset. Errors contain error.code and error.message. Expect 400 for invalid fields, 401/403 for access failures, 404 for missing resources, 409 for stale or locked drafts and 503 when storage is unavailable.

| Endpoint | Required permissions |
| --- | --- |
| GET /customers and /customers/:id | customers.read |
| POST /customers and PATCH /customers/:id | customers.read and customers.write |
| GET /products, /products/:id and /categories | products.read |
| GET /invoices, /invoices/:id and /invoices/policy | invoices.read, customers.read and products.read |
| POST /invoices and PATCH /invoices/:id | All invoice reads plus invoices.write |
| POST /invoices/:id/submit | All invoice reads plus invoices.submit |

Search customers by name, email or phone, products by SKU or name and invoices by customer, UUID fragment or official number. Products accept category UUID. Invoices accept status, approval, inclusive from/to dates and sort values newest, oldest or total. The short reference is a UUID prefix. Only issuance supplies an official number.

Customer writes accept customer_name, email, phone, billing_address and is_active. Inactivate to retain history. Product maintenance belongs outside this scope. Drafts require customer_id, invoice_date, demo_tax_percent and 1–100 distinct items with product_id and quantity. due_date and discount_percent are optional. Send decimal strings. PATCH replaces the complete editor contents and requires revision. Submit only revision. Read the new revision from the response. Existing prices survive edits to retained products. Re-adding a previously removed item uses its current catalogue price. Check the saved preview before submission.

The proposed percentage policy defaults to zero until configured by the server operator. SALES_MAX_DISCOUNT_PERCENT caps the discount for permitted writers and SALES_DEMO_TAX_PERCENT fixes the demo rate. Each accepts 0–100 with up to two decimal places. Use only team-approved values. The client displays the policy and the server checks it again. Positive line amounts round half up to cents with up to three quantity decimals. Round the invoice discount once, then tax the discounted subtotal and round to cents. No per-line allocation or statutory tax claim. Existing drafts without percentage snapshots require manual pricing review.

## Integration gates

- Prayas must review 013 before applying it. It permits a null pre-issue number, keeps issued numbers mandatory and adds dates, pricing snapshots, revision, active customers, unit and stock classification. No permission changes are included. Existing products default to physical. The proposed schema extends the earlier physical-only scope. Do not enable service records until Dev excludes them from stock operations.
- Prayas must assign the explicit application permissions above and approve row visibility. The API assumes a shared business directory and draft pool within permitted rows. The current restricted runtime startup check rejects business table grants. Coordinate a narrow allowlist and matching RLS policies before enabling the module. Keep the runtime restricted and keep maintenance access out of the application.
- Required SQL access for reviewed roles covers SELECT on customers, categories, products, invoices, invoice_items and approval_history. Allow customer INSERT and UPDATE on the five editable fields. Allow invoice INSERT for editor fields, calculated components and created_by. UPDATE covers those editor fields and components, revision, invoice_status, approval_status, submitted_at and submitted_by. Restrict line INSERT and DELETE to editable drafts. Allow INSERT of submitted history only. PostgreSQL FOR SHARE on products and customers also needs UPDATE privilege on at least one column and applicable row visibility. Review a narrow locking function or column privilege with write-denying product policy. No product writes are requested.
- Dev should read submitted/pending and the matching approval_history event. Submission is transactional and increments revision under an invoice lock. Decisions, audit, numbering, fulfillment and stock belong to Dev. Corrections remain locked until an authorized return to draft/not_submitted with a revision increment. No availability endpoint exists. Tiya consumes issued records only. No payment writes occur here.

## Verification and demo

Run npm test, npm run lint, npm run typecheck, npm run build and npm run db:migrate:validate. The default tests mock Auth and SQL. Read-only migration status and hosted database checks require the team's authorized environment.

Import both Sales.postman files into Postman. Use an approved disposable environment only. The collection writes records. Set baseUrl, a local token and the three product UUIDs. Use two active goods at 100 and 250 and installation at 200, with a 10% discount cap and 5% demo tax for this fixture only. Run in order. The collection captures customer and invoice IDs. Never export a populated token.

For the UI walkthrough, sign in, open Sales and billing, create a customer, then open Invoices and create a draft. Add quantities 3, 2 and 1 with a 10% discount. Verify 1,000 subtotal, 100 discount, 45 demo tax and 945 total. Save, refresh, locate the draft, edit and preview it. Submit once and confirm pending status with editing locked. Verify owner visibility with Dev when available.

Synthetic browser captures show the [desktop editor](editor.png), [mobile editor](mobile.png) and [submitted invoice](submitted.png). The last capture follows a quantity change from two to one for the second product.

## Hosted review and local demonstration

Keep client/.env and server/.env ignored. Use the same project for the browser, Auth verification and restricted runtime. In the project dashboard use Settings → API Keys for the publishable key and Connect for the project URL and transaction pooler details. Never place a database URL or privileged key in Vite.

| File | Configuration |
| --- | --- |
| client/.env | VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, VITE_API_URL=/api/v1 |
| server/.env | SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, RUNTIME_DATABASE_URL, PORT=4000, CLIENT_URL=http://localhost:5173 |
| Authorized maintenance environment only | DATABASE_URL for migration status, schema and verification scripts. Keep separate from the application runtime. |

Prayas supplies the approved restricted login via the team's secret manager. Use the project's transaction pooler on 6543 with the matching login. Both pools read server/certificates/supabase-ca.crt and verify the TLS hostname. Omit SSL and TLS query options. Sales needs no Auth Admin key. Use a provisioned active test account with the six permissions above.

From the repository root, run npm run db:migrate:validate. Authorized maintainers can run npm run db:migrate:status, npm run db:check and npm run db:schema:check. For the sales-specific inventory, change to server and run node --import tsx scripts/sales-review.js. It begins a read-only transaction and rolls back. Review table and column privileges alongside RLS. The report checks role metadata and cannot establish effective access by a signed-in user. The existing schema checker expects the original policy set. Prayas should update its expected inventory with any approved policy migration.

Main ends at migration 012. Without 013 or equivalent, invoice_number is mandatory at draft creation and the new fields are absent. Check hosted migration history and equivalent columns before any approved rollout. Do not run write tests on the shared project. For a separately approved disposable target configure SALES_MAX_DISCOUNT_PERCENT=10 and SALES_DEMO_TAX_PERCENT=5 in its server environment, then run npm run dev from the root. Use the walkthrough above and re-open the invoice after signing out and back in. Compare lines, balances and approval history independently. Check that the invoice has no official number, stock movement or payment. Clear demo settings after testing.

## Screenshot index

Synthetic records and simulated Auth only.

- [Customer list](customers.png), [new customer](new-customer.png), [edit](edit-customer.png), [details](customer.png)
- [Products](products.png), [product details](product-detail.png), [picker](picker.png)
- [Filtered invoices](invoices.png), [desktop](editor.png), [tablet](tablet.png), [mobile](mobile.png)
- [Desktop preview](preview-desktop.png), [mobile preview](preview.png), [submission](submitted.png)
