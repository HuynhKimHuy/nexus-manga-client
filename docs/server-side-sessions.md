# Server-side authentication and upload recovery

## Root cause and scope

The old Server Actions independently read the same browser refresh cookie. Two requests could both send token R0: Nest committed R0 -> R1 for the first request, then detected R0 replay and revoked the session for the second. Browser cookie persistence and a Promise per component/request cannot coordinate tabs or instances. The production timestamps supplied with the task are consistent with this race; they do not alone prove which requests replayed R0.

The local real-Nest test reproduces this exact sequence: simultaneous refresh calls return 200/401 and a still-live session is revoked. The replacement passes 100 callers through four pools with a 2-second JWT TTL; exactly one replacement is created and the session stays active. Nest JWT guards, rotation, replay detection, expiration settings and RBAC are unchanged. No backend source changes or production access are needed.

Before:

```mermaid
sequenceDiagram
  Browser->>Next instance A: Access + refresh cookies
  Browser->>Next instance B: Same cookies
  Next instance A->>Nest: Refresh R0
  Nest-->>Next instance A: Access A1, refresh R1
  Next instance B->>Nest: Refresh R0
  Nest-->>Next instance B: Replay: revoke session, 401
```

After:

```mermaid
sequenceDiagram
  Browser->>Next BFF: Random HttpOnly session ID
  Next BFF->>PostgreSQL session DB: Hash ID; read encrypted credentials
  Next BFF->>PostgreSQL session DB: Claim ready + version V -> refreshing + attempt ID (commit)
  Note over Next BFF,PostgreSQL session DB: Competing instances poll; they cannot claim version V
  Next BFF->>Nest: Refresh once, server-only R0
  Nest-->>Next BFF: A1 and R1
  Next BFF->>PostgreSQL session DB: CAS attempt + V; encrypt both tokens; version V+1 (commit)
  PostgreSQL session DB-->>Next BFF: Waiters read V+1
  Next BFF->>Nest: Protected API with A1
  Nest-->>Next BFF: Data
  Next BFF-->>Browser: Data only
```

## Follow-up completion

NestJS continues to store only its existing refresh-token hashes and session metadata for rotation/replay detection. No raw-token store, new Nest persistence or backend migration was added. Encrypted recoverable credentials live only in the Next.js BFF session database described below.

Login/logout now notifies sibling tabs through a storage event containing only a random change UUID. Focus/visibility also rechecks the server session, with no token or user data stored in localStorage. A background focus recheck preserves the mounted UI while verifying identity. Old restore responses cannot overwrite a newer login/logout. Restore only deletes legacy cookies when present; ordinary checks leave cookies unchanged, avoiding needless Server Action cache/UI refreshes.

Folder, single-chapter and page uploads send the user ID captured when their editor/queue opened. The Server Action compares it to the authenticated backend user before any write and returns `UPLOAD_ACCOUNT_CHANGED` on mismatch. This is an additional consistency check; Nest RBAC remains the authority. Queues stop when their owner changes, preserve previous successes and resume only after the same user signs in again.

Reader layout changes now preserve the requested reading page independently of the flip engine's spread start. Page 250 stays the resume page when spread layout displays 249–250, then the viewport returns to a single page. The browser regression waits for an actual two-page layout before checking the portrait transition.

## Invariants and failure handling

- The browser holds 256 random bits in `nexus-manga:session`. SHA-256 of that ID is the primary key. Legacy token cookies are cleared on restore/login/logout and never imported.
- AES-256-GCM uses a fresh 96-bit nonce and 128-bit authentication tag. AAD binds session hash, user ID, backend session ID and access/refresh purpose. Copying ciphertext between sessions or token fields fails authentication. See [Node crypto](https://nodejs.org/api/crypto.html).
- PostgreSQL conditional UPDATE acquires a row lock and rechecks the predicate after concurrent updates. Claim and completion each commit separately. No transaction or database connection is held during an upload or refresh HTTP request. See [PostgreSQL UPDATE](https://www.postgresql.org/docs/18/sql-update.html).
- Claim has a 20-second deadline, backend auth request timeout is 10 seconds, waiter budget is 12 seconds. Waiters return 503 if still pending; they never take over a refresh. Expired claims become invalid, never ready.
- The access preflight margin is min(30 seconds, 20% of the JWT lifetime). This supports short test TTLs without repeated refreshes by waiters. Keep VPS clocks synchronized.
- Completion requires matching version, attempt, refreshing state and live deadlines. Logout commits a revoked tombstone before remote revocation, so an in-flight refresh cannot resurrect it. Backend revocation is best effort and uses the existing revoke endpoint; this endpoint accepts a consumed token to locate its session, without refreshing.
- Timeout, broken connection, malformed rotation response, identity mismatch or failed completion invalidates the attempt and requires login. If the database is unavailable during invalidation, the already-committed refreshing record prevents reuse and later expires closed. If completion committed but its acknowledgement was lost, the request still fails closed and best-effort backend revocation invalidates the issued credentials. No old refresh is retransmitted.
- An ordinary protected API/database outage preserves ready credentials. 401/403 from a validated user lookup invalidates that version. A delayed 401 from version V reads V+1 without forcing another rotation.
- All authentication entry points are Server Actions. An explicit exact Origin check (plus cross-site Fetch Metadata rejection) supplements Next's built-in Server Action protections, including login/logout/restore. No CORS wildcard or permissive `allowedOrigins` is introduced.
- Only a structured Nest `UNAUTHORIZED` 401 is retried, at most once. In the reviewed users/mangas/genres routes this is emitted before controller writes by authentication/authorization guards. A gateway/unknown 401, network failure, timeout or 5xx never triggers a write retry. Preserve this invariant when adding protected routes; business handlers must not emit this code after writing.
- Logs contain requestId, endpoint without query, status, stage and fixed reason codes. No credential, cookie, SQL error object, password, encryption key or raw backend error is logged by the session modules.

## Database provisioning (operator action, not run on production by this change)

Use the existing PostgreSQL server with a **separate** `nexus_bff_sessions` database. Keep `nexus_manga_import` and its tables/sessions unchanged. Do not mount init scripts over the existing volume and do not run `down -v`.

Connect as the PostgreSQL DBA using a protected client configuration (e.g. `PGSERVICE`/`.pgpass`, not a password in shell history):

```sql
CREATE ROLE nexus_bff_session LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
-- psql interactive command: prompts without recording the password in SQL/history
\password nexus_bff_session
CREATE DATABASE nexus_bff_sessions;
REVOKE ALL ON DATABASE nexus_bff_sessions FROM PUBLIC;
GRANT CONNECT ON DATABASE nexus_bff_sessions TO nexus_bff_session;
\connect nexus_bff_sessions
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
```

Run migrations with the DBA/owner connection to this dedicated database. The migration creates `bff_session.sessions` and grants the fixed runtime role schema USAGE and table SELECT/INSERT/UPDATE/DELETE only. Web never receives an owner connection. This role has no membership in application roles and no application-table privileges. If existing cluster-wide PUBLIC grants allow application data access, audit them before rollout; do not grant such access to the BFF role. Restrict database networks/pg_hba to the Docker network as appropriate.

`migrations/session/001.up.sql` stores ID hash, backend session ID, user ID, encrypted access/refresh tokens, access expiration and proactive refresh time, absolute session expiration, refresh state, credential version, attempt ID/deadline, failure reason and timestamps. There are no cross-database foreign keys. `001.down.sql` drops only the BFF table/schema.

The migration runner uses a transaction, advisory migration lock and version journal, and supports idempotent up/down. It refuses `nexus_manga_import` or databases containing application users/mangas tables. DDL errors roll back the whole migration. Back up the dedicated database before later schema changes.

## Environment and Docker

Set in the protected deployment `.env.production` (never commit it):

| Variable | Purpose |
| --- | --- |
| `NEXUS_SESSION_DATABASE_URL` | `postgresql://nexus_bff_session:<URL-encoded secret>@postgres:5432/nexus_bff_sessions`; runtime DML role only |
| `NEXUS_SESSION_ENCRYPTION_KEY` | Exactly 32 random bytes, standard base64; generate once with `openssl rand -base64 32` |
| `NEXUS_SESSION_ORIGIN` | Exact external origin, e.g. `https://nexusmanga.loan`, including port if nonstandard |
| `NEXUS_SESSION_MIGRATION_URL` | Owner/DBA URL to the dedicated DB; migration job only |
| `BACKEND_NETWORK` | Existing backend Docker network (default `nexus-manga-production_default`) |
| `NEXUS_API_URL` / `BACKEND_API_URL` | Existing internal Nest API URL; `http://api:3000` with the backend overlay |

Every web instance must share the same session database and encryption key. For multiple Next instances also use the same build and `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` (Next deployment requirement, separate from token encryption). Keep PostgreSQL unexposed on public interfaces. Use TLS with certificate validation for database traffic leaving the private host/network.

Layer `compose.backend.yaml` so web can resolve `postgres` on the existing backend network. `compose.session-migrate.yaml` adds a one-off migration service with the owner secret, separate from web. Docker copies only migration/health scripts and session SQL; runtime `pg` is included in the standalone Next dependency trace. Healthcheck `/api/session-health` checks table access and encryption-key shape without disclosing errors. `npm run session:health` provides a CLI check. Each instance uses at most five PostgreSQL runtime connections; migration/test pools are separate.

## Deployment order

1. Record current frontend image/config and back up the dedicated session DB if present. Let active uploads finish or explicitly pause them. This release intentionally requires existing browser sessions to log in once; no legacy refresh tokens are migrated.
2. Provision database/role above, set secrets and exact Origin, confirm Docker network name. Preserve all existing manga DB settings, including `POSTGRES_DB=nexus_manga_import` for Nest. Do not run BFF migration against it.
3. Build/tag the new frontend image. No backend code deployment or JWT TTL change is required.
4. Run the one-off migration before starting any new web instance:

```bash
docker compose --env-file .env.production -f compose.yaml -f compose.backend.yaml -f compose.session-migrate.yaml --profile migration run --rm session-migrate
```

5. Start the new web image on the backend network:

```bash
docker compose --env-file .env.production -f compose.yaml -f compose.backend.yaml up -d --no-deps web
```

6. Confirm container health, same-origin login/restore/admin access/logout, two tabs and a small multi-chapter upload in staging first. Verify no token cookies or token fields in browser responses. Inspect fixed refresh reason codes and 401/503 rates. Configure reverse-proxy multipart size/timeouts consistently with the existing 100 MiB Server Action limit and 180-second upstream timeout; do not configure automatic upstream retry of multipart POSTs.
7. Expired/revoked rows can be removed in small batches using the dedicated database owner or runtime role. Retain tombstones until `expires_at` to preserve incident context; deleting a tombstone early still fails closed because a missing ID is unauthorized. Never delete backend/application sessions as part of this cleanup. An example manual batch:

```sql
DELETE FROM bff_session.sessions WHERE id_hash IN
 (SELECT id_hash FROM bff_session.sessions WHERE expires_at < clock_timestamp() - interval '1 day' LIMIT 500);
```

## Rollback

1. Pause uploads and drain all new web instances. Restore the prior frontend image/config. Users must log in again; new opaque cookies cannot be interpreted by the old release. Do not convert stored tokens back into browser cookies. The old release retains its known concurrent-refresh defect, so avoid long concurrent upload runs until the fix is restored.
2. Keep the dedicated session DB and encryption secret for diagnosis/roll-forward. Nest/application data and existing backend sessions were never migrated or altered. Restore previous networking/environment settings as needed.
3. Only after every BFF instance is stopped and the dedicated DB is backed up, optionally remove BFF schema using the new image's migration job:

```bash
docker compose --env-file .env.production -f compose.yaml -f compose.backend.yaml -f compose.session-migrate.yaml --profile migration run --rm session-migrate node scripts/session-migrate.mjs down
```

4. The runtime role/database can remain unused. Do not drop a shared role or application database. An up migration can recreate the BFF schema later; users sign in again.

## Upload behavior and remaining limits

Each protected request checks the store and proactively refreshes before dispatch, including every chapter. Explicit pre-write authentication rejection permits one retry of the same buffered multipart body. Confirmed successes/existing chapters are skipped; actual Nest chapter-number uniqueness also prevents duplicate chapter creation. Existing page-number upsert behavior is preserved.

401/403/429/503 pauses the queue; per-chapter results and selected files remain in the current tab. The expired-session link rechecks auth and opens the sign-in page. Upload windows stay mounted while signed out, are hidden from other accounts, and stop before another chapter when the account changes. Sign in to the same account, reopen the window, then choose continue; successful chapters are not resent. Closing/reloading the tab or explicitly closing the upload window loses File objects and in-memory progress; reselecting the folder rechecks existing chapters before sending anything.

Unknown multipart outcomes remain blocked until a server read confirms the chapter exists. An absent result does not prove an earlier request has stopped. Automatic retries of those entries remain disabled; operator investigation may be needed if no result ever appears. Cross-client exactly-once delivery is not claimed without backend idempotency keys. Already-dispatched writes can complete during logout. Remote revoke may fail during a backend outage, but local revocation prevents BFF reuse; the UI reports the failure.

A crash/timeout during rotation can require login even if the backend successfully rotated. This is deliberate: no safe recovery protocol exists in the unchanged backend. Key changes invalidate sessions; this initial implementation supports one active encryption key, so rotate it through a coordinated sign-in reset. Healthcheck verifies configuration shape/access, not the ability to decrypt every existing row. Keep clocks synchronized and cap instance count/pool use for the VPS.

## Validation commands

Run unit/lint/types/build from the frontend:

```bash
npm ci
npm test
npm run lint
npm run typecheck
npm run build
```

Integration tests use an isolated PostgreSQL 18 container on loopback 5559, with fake test-only credentials. They reject a configured test DB name not ending in `_test`. Do not point them at application data:

```bash
docker run -d --name nexus-bff-session-test -e POSTGRES_PASSWORD=bff-test-only -e POSTGRES_DB=bff_session_test -p 127.0.0.1:5559:5432 postgres:18-alpine
# Provision test runtime role as in tests/session/session.test.mjs; revoke public CREATE as in production instructions.
# For the default disposable database only:
docker exec nexus-bff-session-test psql -U postgres -d bff_session_test -c 'REVOKE CREATE ON SCHEMA public FROM PUBLIC'
npm run test:session
npx playwright install chromium
npm run test:browser
```

The real-Nest contract test additionally needs the sibling backend built and migrated into `bff_api_test` on that container (explicit NODE_ENV=test, PostgreSQL host 127.0.0.1/port 5559, fake JWT/R2 secrets; see test script). It runs a local API at 3197 with a 2-second JWT TTL:

```bash
npm run test:session:backend
```

Set `NEXUS_TEST_API_ROOT` if the backend is elsewhere. Run backend `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` and `RUN_DB_TESTS=1 npm run test:e2e` with that isolated DB/environment. Existing real-Nest multipart e2e tests use mocked object storage; no production bucket is used. The browser session test uses a contract fixture backend and real Next production build/PostgreSQL; the separate Nest contract test uses real Nest authentication.


## Full end-to-end verification

`npm run test:e2e:full` covers Chromium -> production Next -> real Nest -> PostgreSQL -> local HTTPS S3 transport. Only the external object-storage endpoint is substituted; the Nest guards, JWT rotation, upload parsing, storage SDK calls and chapter/page database writes are real. It uses JWT TTL 2 seconds and deliberately revokes the session while chapter 2 is authorized, then verifies chapter 3 stops, account B cannot resume account A's window, and account A can resume all five chapters. Assertions require exactly five chapters, ten distinct pages, ten storage PUTs, unchanged IDs for the first two completed chapters, successful final logout, and opening the published chapter with images fetched from the HTTPS storage endpoint.

Prerequisites: Node.js compatible with the projects, Docker, OpenSSL, Playwright Chromium, a production frontend build, and the sibling backend already built. Use the disposable PostgreSQL 18 test container above and wait for `pg_isready` before running tests. The full test creates/migrates only `bff_full_api_test` and `bff_full_session_test` on that test PostgreSQL server; it uses generated test certificates and fake storage credentials. It cleans its users/manga/session records, processes, HTTPS service and temporary files on completion. It never contacts production R2.

```bash
npm run build
# Run from the frontend repository; set NEXUS_TEST_API_ROOT if the sibling path differs.
npm run test:e2e:full
```

For a full local check run `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:session`, `npm run test:browser`, and `npm run test:e2e:full`. The real-Nest auth contract suite `test:session:backend` additionally expects the separately migrated `bff_api_test` as documented above. The existing backend source, local application data and production deployment remain untouched.

Remaining operator work: provision the dedicated BFF database/role and protected secrets, run the migration job, verify the real reverse proxy and R2 credentials in staging, then deploy/rollback using the earlier instructions. Those actions are intentionally not performed against the VPS by this implementation.
