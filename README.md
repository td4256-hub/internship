# VHIR ERP

Foundation for the VHIR ERP and Business Operations Management System. The current screen and API health route verify local connectivity; business modules are future work.

## Prerequisites

- Node.js 20.19+ or 22.12+ and npm (verified with Node 24.24.0 and npm 11.21.3).
- Access to the existing hosted Supabase project for database checks. No local database is needed.

## Teammate onboarding

1. Clone the repository and check out `feat/project-foundation`.
2. Run `npm run setup` at the root. This installs both workspaces.
3. Copy `client/.env.example` to `client/.env` and `server/.env.example` to `server/.env`.
4. Fill in the Supabase project URL and publishable key in both files. Put the hosted PostgreSQL transaction pooler connection string (port 6543) in `server/.env` as `DATABASE_URL`. Keep the password and URL out of Git. Do not add `sslmode`, `sslrootcert`, or other SSL parameters to this URL; the server configures verified TLS itself.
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

API: http://localhost:4000/api/v1/health. Vite proxies `/api` to the local server. `VITE_API_URL` defaults to `/api/v1`. Set `CLIENT_URL` to the exact browser origin if changing the client port. CORS allows that origin.

## Folder responsibilities

- `client/src`: React entry, temporary screen, styles, reusable UI, routes, context, hooks, API and Supabase clients.
- `server/src/config`: validated environment and external clients; `middleware`: cross-cutting HTTP behavior; `routes` and `controllers`: REST transport; `services`: business operations; `models`: data access; `validators`: Zod schemas.
- `server/database`: future reviewed migrations and seeds. No schema changes are part of this milestone.
- `server/tests`: API tests; `docs`: requirements, architecture, database, workflows, design and API notes.

The repository is public. Never add real environment files, credentials, private company documents, or customer data. Supabase Auth and privileged backend operations are future work.
