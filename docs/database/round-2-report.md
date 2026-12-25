# SETUP-06 execution and verification report

## Applied schema

The configured Supabase API project reference matched the database pooler username, the pooler used port 6543, and TLS CA and hostname verification remained enabled. Read-only preflight found PostgreSQL 17.12, zero public base tables, no migration history, zero Auth users, and the required Supabase roles. The original ten SQL files were additive for that state and did not alter `auth` structures. Corrective migration 011 replaced only the project stock-posting function.

`npm run db:migrate` applied migrations 001–010. Independent review found that migration 007 attempted to insert a negative delta into a nonnegative balance column before conflict handling, blocking sales and negative adjustments. Because 007 was already applied, forward-only **011_stock_balance_posting_fix.sql** replaced the trigger function with update-first balance posting. Migration status reported **11 applied, 0 pending** with matching file checksums; replay after 011 reported **Applied 0 migration(s)**. The live catalog contains exactly **24 application tables**, **46 foreign keys**, **52 check constraints**, **16 unique constraints**, **24 primary keys**, and **67 indexes**. All 24 tables have RLS enabled. Five expected policies exist, all limited to `authenticated`; no anonymous policy exists. The two financial views use `security_invoker` and are not granted to application roles.

## Security and identity

`anon`, `service_role`, and the prepared `vhir_runtime` role have no direct application table DML rights. `authenticated` has only the reviewed draft inventory and balance rights, subject to RLS. `vhir_runtime` is `NOLOGIN`, `NOBYPASSRLS`, and has no business grants. The privileged `DATABASE_URL` is confined to maintenance tools; normal API startup no longer imports its pool. A separate, restricted runtime login and precise grants are pending business API design.

The two security-definer role helpers have an empty fixed search path, qualify their table/function references, and are executable by `authenticated` only. Ordinary `anon` and `authenticated` roles have no SELECT right on `auth.users`. Application `users.user_id` has a live FK to `auth.users.id` with restricted deletion. Account deactivation is the supported foundation; future trusted user management can fetch email through a backend Auth Admin integration or reviewed narrow function without broad Auth table grants.

## Verification

- Existing automated tests: **6 passing tests across two files** (API plus migration tooling).
- Live database integration tests: **21 passing tests in one file**, including an isolated negative-delta balance probe. Every synthetic insert ran inside a rolled-back transaction; a final read-only count found **zero rows across all 24 application tables**.
- Integration coverage includes invalid FKs and checks where an Auth identity is not needed; duplicate role mapping and SKU; negative balance; owner adjustment rejection; audit immutability; anonymous denial; no-user draft visibility; temporary DDL rollback; transaction-scoped advisory lock contention; and concurrent duplicate SKU serialization.
- The migration runner unit tests cover ordered checksums, changed history, replay, rollback, and lost COMMIT response reconciliation. Live replay applied zero migrations. Actual migration rollback on failure was not induced on shared schema; only isolated temporary DDL rollback and runner simulation were tested.
- Dependency tree verification (`npm ls --depth=0`), client and server builds, lint, type checks, live `db:check`, and final migration status passed. The local API health endpoint and frontend proxy both returned `{"status":"ok"}` after the migration-pool refactor.

## Database-level versus future transaction guarantees

The database enforces PKs, FKs, unique keys, checks, status domains, immutable audit/approval/stock history, payment guards, receipt quantity guards and balance changes from inserted stock movements. RLS and grants restrict direct client access. **It does not automatically create** an approval event, audit event, notification, stock movement, or payment when a business document changes state. Future authorized services must perform these steps in one database transaction with row locking and idempotency:

1. Invoice issuance: verify owner approval, line/subtotal consistency and unique issuance; for immediate handover, issue, post sale movements and audit together.
2. Deferred dispatch: lock issued invoice items and balances, post only physical handover movements and audit.
3. Goods receiving: lock approved order lines, confirm accepted quantities, post receipt movements and audit together; preserve partial receipt state.
4. Customer payment: lock invoice, record confirmed payment, update status and audit atomically. Payment must never change inventory.
5. Supplier payment: lock supplier invoice, record confirmed payment, update payable status and audit atomically.

The database has no Auth users. To avoid modifying Supabase-managed Auth data, positive cases requiring an application user could not be exercised: issued invoices and duplicate issuance numbers, confirmed payment/idempotency and concurrent overpayment, approved purchase orders and wrong-order receipt linkage, supplier invoice uniqueness and payment idempotency, owner-approved history and positive stock movements. Their constraints or triggers were inspected in the live catalog, but their runtime behavior still needs tests with approved Auth identities or an isolated environment. Inactive-user behavior also needs an Auth-linked application record. Exact RBAC grants and owner self-approval policy remain unresolved. Do not treat a supporting column as completed business behavior.

## Remaining policies

Owner-created draft approval, excess deliveries, short closing, overpayments/refunds, supplier accounting and statutory tax rules require owner decisions. Current schema uses restrictive defaults and does not invent those workflows. See `schema-mapping.md`.
