# VHIR ERP

Foundation for the VHIR ERP and Business Operations Management System. The current screen and API health route verify local connectivity; business modules are future work.

## Prerequisites

- Node.js 20.19+ or 22.12+ and npm (verified with Node 24.24.0 and npm 11.21.3).
- Access to the existing hosted Supabase project for database checks. No local database is needed.

## Teammate onboarding

1. Clone the repository and check out the shared working branch.
2. Run `npm run setup` at the root. This installs both workspaces.
3. Copy `client/.env.example` to `client/.env` and `server/.env.example` to `server/.env`.
4. Fill in the Supabase project URL and publishable key in both files. Put the restricted runtime transaction pooler connection string (port 6543) in `server/.env` as `RUNTIME_DATABASE_URL`. `DATABASE_URL` is for maintenance commands only. Keep passwords and URLs out of Git. Do not add `sslmode`, `sslrootcert`, or other SSL parameters; the server configures verified TLS itself.
5. Run `npm run db:check` to verify the hosted database, then `npm run dev`.
6. Open http://localhost:5173. The temporary screen should display “API connected”.

The app and health route can run without Supabase credentials during foundation work. `db:check` requires `DATABASE_URL`.

The official Supabase root CA is tracked at `server/certificates/supabase-ca.crt`, so teammates do not need to download it. The server trusts that CA for its PostgreSQL connection and keeps certificate and hostname verification enabled. The production build copies it to `server/dist/certificates`. If Supabase rotates its CA, replace the tracked certificate from the project's Database SSL settings and rebuild.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run setup` | Install all workspace dependencies |
| `npm run dev` | Start client and API |
| `npm run dev:client` | Start Vite only |
| `npm run dev:server` | Start Express only |
| `npm run build` | Build client and server |
| `npm run lint` | Lint both workspaces |
| `npm run typecheck` | Type check both workspaces |
| `npm run test` | Run API tests |
| `npm run db:check` | Read-only PostgreSQL connectivity check |
| `npm run db:migrate:validate` | Validate ordered migration files and checksums locally |
| `npm run db:migrate:status` | Read-only hosted migration status |
| `npm run db:migrate` | Apply new migrations after team review and authorization |
| `npm run db:schema:check` | Verify live tables, history, RLS, grants and constraints without changes |
| `npm run db:test` | Run rollback-only live PostgreSQL integrity tests |

API: http://localhost:4000/api/v1/health. Vite proxies `/api` to the local server. `VITE_API_URL` defaults to `/api/v1`. Set `CLIENT_URL` to the exact browser origin if changing the client port. CORS allows that origin.

## Folder responsibilities

- `client/src`: React entry, temporary screen, styles, reusable UI, routes, context, hooks, API and Supabase clients.
- `server/src/config`: validated environment and external clients; `middleware`: cross-cutting HTTP behavior; `routes` and `controllers`: REST transport; `services`: business operations; `models`: data access; `validators`: Zod schemas.
- `server/database`: applied migration history in SQL files and future reviewed migrations and seeds.
- `server/tests`: API tests; `docs`: requirements, architecture, database, workflows, design and API notes.

## Database foundation

SETUP-06 applied the original 10 ordered SQL migrations plus corrective migration 011 for 24 application tables under `server/database/migrations` to the shared development Supabase database. Read [schema mapping](docs/database/schema-mapping.md), [migration instructions](docs/database/migrations.md), [Round 2 verification report](docs/database/round-2-report.md) and [remaining checklist](docs/database/round-2-checklist.md) before proposing schema changes. The migration tool uses transaction-scoped locking with the Supabase transaction pooler. Coordinate one migration owner per change and never edit an applied migration.

`DATABASE_URL` is the privileged migration/check connection and is imported only by database maintenance commands. Normal API startup does not load it. The database has a `vhir_runtime` role with no login or RLS bypass. Migration 012 grants it limited access to the four auth/RBAC tables. Business tables still require separately reviewed grants and server-side authorization. Do not put a privileged database URL in an API runtime variable. Application identities reference `auth.users`; ordinary roles cannot query the Auth schema. Authorized user management must retrieve email through a trusted server-side Supabase Auth Admin integration or narrowly reviewed function, never by granting broad `auth.users` access.

The repository is public. Never add real environment files, credentials, private company documents, or customer data.

## Authentication setup

See [API contract](docs/api-auth-contract.md). The client requires `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. The API requires `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and restricted `RUNTIME_DATABASE_URL`; `SUPABASE_SERVICE_ROLE_KEY` is server-only and required for account invitations. `DATABASE_URL` remains maintenance-only. Migration 012 is applied and a restricted runtime login and first owner are configured in this development environment. No public self-registration exists.
