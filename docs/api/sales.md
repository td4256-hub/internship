# Product sales and draft billing

The `/sales` workspace uses the existing Supabase session, protected React Router route and bearer API. The Module 1 UI is maintained JavaScript/JSX and uses Tailwind plus the existing sales stylesheet. Customers, product catalogue, draft editing, preview and submission are included. All catalogue entries are physical goods; service and installation selection/billing are removed. No product maintenance, invoice approval, issuance, stock availability promise, dispatch or payment recording is implemented here.

## Contract

Every endpoint is under `/api/v1`. JSON success contains `data`; lists contain `data.rows` and `data.more`. Search, `limit` (1–100, default 15) and `offset` are supported. Errors are 400 invalid input, 401 unauthenticated, 403 unauthorized/inactive, 404 missing resource, 409 stale/locked draft or database serialization conflict, and 503 unavailable storage. SQL error text is never returned.

| Endpoint | Permissions |
| --- | --- |
| GET /customers and /customers/:id | customers.read |
| POST /customers; PATCH /customers/:id | customers.read, customers.write |
| GET /products, /products/:id, /categories | products.read |
| GET /invoices, /invoices/:id, /invoices/policy | invoices.read, customers.read, products.read |
| POST /invoices; PATCH /invoices/:id | Invoice reads plus invoices.write |
| POST /invoices/:id/submit | Invoice reads plus invoices.submit |

Customers accept name, email, phone, billing address and active state. Inactivation preserves history. Drafts accept customer UUID, invoice date, optional due date, zero `discount_percent`, zero `demo_tax_percent`, and 1–100 distinct product UUID/quantity lines. PATCH replaces the editor contents and requires `revision`. Submit accepts only `revision`. Client-supplied prices, official numbers, statuses and payment/stock fields are rejected by strict Zod schemas.

Search customers by name/email/phone, products by SKU/name and invoices by customer/UUID/official number. Product lists accept a category UUID; invoice lists accept status, approval, inclusive from/to dates and newest/oldest/total sorting. The short draft reference is a UUID prefix, never an official invoice number. Reloading reads the persisted record through GET; the workspace returns to its directory on a full browser refresh.

Retained product lines keep their saved prices during edits. New/re-added lines use current catalogue prices. Products and customers must be active and valid at each save and submission. A repeatable-read transaction gives a consistent catalogue/customer snapshot without granting UPDATE merely to lock product rows. Invoice writes lock the editable invoice and recheck its revision. Concurrent serialization/deadlock conflicts return 409 for reload.

## Pricing policy

Business rates are unresolved. Both rates are hard-disabled to zero in the API and in runtime SQL. The previous SALES_MAX_DISCOUNT_PERCENT and SALES_DEMO_TAX_PERCENT overrides have no effect. Re-enabling any rate requires a separately reviewed policy and migration; there is no statutory tax implementation here.

Amounts use decimal strings and integer arithmetic, with PostgreSQL independently generating line/grand totals. Positive line amounts round half up to two decimals; quantity allows three decimals. The arithmetic library tests the proposed discount-before-tax formula independently, including the historical 945 example, but that formula is not enabled for business billing. Every saved line and invoice total is reconciled before commit/submission. Legacy invoices without rate snapshots remain locked for pricing review.

## Permissions and downstream contract

The authorized and applied [014 migration](../../server/database/migrations/014_sales_runtime.sql) grants the existing runtime role only the reviewed columns/operations. No new login is created. Only business_owner and sales_billing_staff receive the six sales permissions. Their authorized directory and invoice pool is shared across staff; there is no creator-only restriction. Other roles receive no new business permissions.

After verifying the bearer token and active application user, the server sets `vhir.actor_id` transaction-locally from that identity. Actor input is never read from the request body. RLS rechecks active membership and permission mappings. Browser/anon/authenticated/service_role gain no sales table access. The existing restricted server connection remains a trusted server boundary; database credentials must never be given to staff or clients. The authentication foundation's user-management grants remain protected by its existing server permissions.

Submission atomically changes `draft/not_submitted` to `submitted/pending`, increments revision and appends a submitted approval_history event. Duplicate submission and further edits return 409. The owner can read the pending invoice/history. There is no owner decision API in this integration. The approval module must separately review its future capability, numbering at issuance and rejection return to `draft/not_submitted` with a revision increment. The sales runtime capability cannot approve or issue, including for an owner making a sales request. Existing issued-number uniqueness, issued guards, approval constraints, payment/fulfillment defaults and all inventory/payment triggers remain intact. Drafts/submission write only customers, invoices, invoice_items and submitted approval_history.

## Verification

Run `npm test`, `npm run build`, `npm run lint`, `npm run staticcheck` and `npm run db:migrate:validate`. `npm run typecheck` is a compatibility alias for JavaScript static checking; it does not run a TypeScript compiler. These unit/API regressions mock Auth/SQL. For read-only hosted inspection, use the existing authorized maintenance environment: `npm run db:migrate:status`; from `server/`, run `node scripts/sales-review.js` and `node scripts/auth-sales-readonly.js`. The historical development target had 001–014 applied; its **current** state is unverified because the maintenance login failed authentication. Never apply migrations merely to make the schema checker pass.

See [the integration report](../integration/pr4-sales.md) for actual evidence, the completed authorized development rollout, remaining fixture gates and exact SQL. See [disposable hosted setup](../integration/sales-hosted-testing.md) for exact project, secret configuration and browser-test instructions. Local isolated PostgreSQL tests are distinct from hosted Supabase and use a synthetic local auth.users compatibility table, never real Auth identities. Their business records and identities roll back at suite teardown.

For a fresh disposable local PostgreSQL instance, bind PostgreSQL 17 to `127.0.0.1:55434` with a local test-only postgres user (the harness uses local plaintext transport, not a hosted TLS override). Run `node scripts/isolated-migrate.js` from `server/` once on that empty instance. It bootstraps local compatibility roles/auth table and uses the existing migration runner for all 16 current migrations plus idempotent replay. Then `npm run test:sales:isolated` from the root runs the rollback-only SQL/API/RLS checks. Set `NEWMAN_BIN` to a locally installed Newman executable to include all 19 Postman assertions. After `npm run build`, set `PLAYWRIGHT_MODULE` to a local Playwright Core module and `BROWSER_BIN` to a Chromium executable to include the built-client browser check with synthetic Auth. Run `npm run db:test:isolated` to check the 21 foundation database tests against the same isolated schema. Test tools remain outside application dependencies. The harness is fixed to localhost and cannot use a hosted URL.

Import the sanitized Sales.postman collection/environment only against an authorized disposable target. Supply a local token, three physical products priced 100/250/200, and quantities 3/2/1. The active policy gives subtotal/total 1000.00, discount/tax 0.00. The collection creates/edits a customer, creates/edits/reloads an invoice, submits once, then verifies duplicate/locked rejection. Do not export populated tokens or run it on shared Supabase without separate authorization. Hosted testing needs approved disposable owner, sales, unrelated and inactive identities created through supported Auth provisioning, never direct Auth SQL.

## Historical screenshots

The PR's 14 original PNGs were reviewed and preserved as historical evidence. They show synthetic records and simulated Auth before integration, including the removed service item and demo rates. They do not represent the corrected product-only build or establish hosted persistence. Exact Figma measurements and a new live browser walkthrough remain unverified.
