# Server-side authentication and upload recovery

## Stateless RS256 contract (2026-12-26)

The backend `TokenService` now issues RS256 access JWTs with `sub`, `tokenUse='access'`, `iat` and `exp`. Login and refresh use the stateless methods in `AuthService`; the older backend `SessionService` still contains the legacy rotation implementation but is not used by these endpoints. Access JWTs have no `sid` or role claim.

- Login POSTs email/password and reads `data.accessToken`, `data.user` and the HttpOnly `refreshToken` Set-Cookie header server-side.
- Refresh POSTs `{}` with the backend refresh cookie, receives an access token without a user object, and receives the **same** refresh JWT with the **same** cookie expiry. The BFF checks subject, refresh-token equality and absolute expiry. Refresh does not extend the BFF cookie or session lifetime.
- Backend logout/revoke endpoints only clear the backend cookie. They cannot revoke stateless JWTs. BFF logout deletes its own session row and clears browser cookies, without making a backend revocation call. A concurrent refresh cannot complete after the row is deleted.
- The BFF generates its own random 256-bit session ID and stores only its hash. It neither derives an ID from JWT claims nor invents a backend session identifier.
- Roles and account status come from the protected user endpoint; backend guards remain responsible for signature verification and authorization. Parsing trusted backend JWT responses in the BFF is not signature verification.

### Schema compatibility

Migration `002.up.sql` makes the legacy `backend_session_id` column nullable. It preserves the column and existing data; new inserts omit it. Run `npm run session:migrate` against the dedicated BFF store before starting this frontend. Migration 002 has been applied to the configured local BFF database without changing existing rows. Other environments still require the owner migration before this frontend starts.

Encryption AAD now uses only the BFF session hash, user ID and credential purpose. Existing rows encrypted with the old backend-session context fail closed and require login again. No bulk deletion or conversion is performed. Migration 002 rollback fails safely if NULL values remain; it never fabricates identifiers or removes rows to satisfy the old constraint.

### Diagnosing a login 503

A backend login can return 200 while the BFF INSERT fails. `SessionService.create` now reports fixed diagnostic reasons such as `SessionSchemaUpgradeRequired` for SQLSTATE 23502 on the legacy backend ID, `SessionStorePermissionDenied`, or `SessionStoreAuthenticationFailed`. It discards database error text and failed-row detail, which may contain credentials. The login request ID is preserved through the insert diagnostic.

Both `/api/session-health` and `npm run session:health` validate required session columns, nullable legacy backend ID, schema access and every required DML privilege. A store with migration 001 alone is unhealthy even if a SELECT works. The CLI health/migration scripts now load Next environment files, so local configuration matches the application. Migration still requires an explicit owner URL; the runtime role never performs DDL or invents a backend ID.

### Verification

`npm run test:session:stateless` tests real RS256 JWTs through a local HTTP backend fixture and an in-memory BFF repository. It covers login/cookie/restore/logout, actual access expiry, concurrent refresh, unchanged refresh token/expiry, identity mismatch, logout racing refresh, and live admin-role/status checks. It does not require or modify a database. For an opt-in real local browser/backend/PostgreSQL test, run `NEXUS_LOCAL_SESSION_E2E=1 npm run test:session:local`; it creates a fresh test account and only ages/deletes its own BFF session. See the latest [validation record](server-side-sessions-validation.md) for actual results.

The PostgreSQL, real-backend and browser suites require disposable isolated test databases and exercise database writes/cleanup. They must not run against existing user data. The dated validation record documents the previous stateful backend; it is not validation of the current contract.

Login/logout now notifies sibling tabs through a storage event containing only a random change UUID. Focus/visibility also rechecks the server session, with no token or user data stored in localStorage. A background focus recheck preserves the mounted UI while verifying identity. Old restore responses cannot overwrite a newer login/logout. Restore only deletes legacy cookies when present; ordinary checks leave cookies unchanged, avoiding needless Server Action cache/UI refreshes.

Folder, single-chapter and page uploads send the user ID captured when their editor/queue opened. The Server Action compares it to the authenticated backend user before any write and returns `UPLOAD_ACCOUNT_CHANGED` on mismatch. This is an additional consistency check; Nest RBAC remains the authority. Queues stop when their owner changes, preserve previous successes and resume only after the same user signs in again.

Reader layout changes now preserve the requested reading page independently of the flip engine's spread start. Page 250 stays the resume page when spread layout displays 249–250, then the viewport returns to a single page. The browser regression waits for an actual two-page layout before checking the portrait transition.

## Invariants and failure handling

- The browser holds 256 random bits in `nexus-manga:session`. SHA-256 of that ID is the primary key. Legacy token cookies are cleared on restore/login/logout and never imported.
- AES-256-GCM uses a fresh 96-bit nonce and 128-bit authentication tag. AAD binds BFF session hash, user ID and access/refresh purpose. Copying ciphertext between sessions or token fields fails authentication. See [Node crypto](https://nodejs.org/api/crypto.html).
- PostgreSQL conditional UPDATE acquires a row lock and rechecks the predicate after concurrent updates. Claim and completion each commit separately. No transaction or database connection is held during an upload or refresh HTTP request. See [PostgreSQL UPDATE](https://www.postgresql.org/docs/18/sql-update.html).
- Claim has a 20-second deadline, backend auth request timeout is 10 seconds, waiter budget is 12 seconds. Waiters return 503 if still pending; they never take over a refresh. Expired claims become invalid, never ready.
- The access preflight margin is min(30 seconds, 20% of the JWT lifetime). This supports short test TTLs without repeated refreshes by waiters. Keep VPS clocks synchronized.
- Completion requires matching version, attempt, refreshing state and live deadlines. Logout deletes the row, so an in-flight refresh cannot resurrect it.
- Timeout, broken connection, malformed refresh response, identity mismatch or failed completion invalidates the attempt and requires login. If the database is unavailable during invalidation, the committed refreshing record later expires closed. The BFF does not claim to revoke backend JWTs after a failure.
- An ordinary protected API/database outage preserves ready credentials. 401/403 from a validated user lookup invalidates that version. A delayed 401 from version V reads V+1 without forcing another refresh.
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

Unknown multipart outcomes remain blocked until a server read confirms the chapter exists. An absent result does not prove an earlier request has stopped. Automatic retries of those entries remain disabled; operator investigation may be needed if no result ever appears. Cross-client exactly-once delivery is not claimed without backend idempotency keys. Already-dispatched writes can complete during logout. If local session deletion fails, the browser cookie is still cleared and the UI reports that the BFF session could not be deleted.

A crash/timeout during refresh currently requires login even though the stateless refresh token remains reusable at the backend. The BFF conservatively retains its existing fail-closed attempt policy. Key changes invalidate sessions; this initial implementation supports one active encryption key, so rotate it through a coordinated sign-in reset. Healthcheck verifies configuration shape/access, not the ability to decrypt every existing row. Keep clocks synchronized and cap instance count/pool use for the VPS.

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

`npm run test:e2e:full` covers Chromium -> production Next -> real Nest -> PostgreSQL -> local HTTPS S3 transport. Only the external object-storage endpoint is substituted; the Nest guards, stateless JWT authentication, upload parsing, storage SDK calls and chapter/page database writes are real. It uses JWT TTL 2 seconds and deliberately invalidates the BFF session while chapter 2 is authorized, then verifies chapter 3 stops, account B cannot resume account A's window, and account A can resume all five chapters. Assertions require exactly five chapters, ten distinct pages, ten storage PUTs, unchanged IDs for the first two completed chapters, successful final logout, and opening the published chapter with images fetched from the HTTPS storage endpoint.

Prerequisites: Node.js compatible with the projects, Docker, OpenSSL, Playwright Chromium, a production frontend build, and the sibling backend already built. Use the disposable PostgreSQL 18 test container above and wait for `pg_isready` before running tests. The full test creates/migrates only `bff_full_api_test` and `bff_full_session_test` on that test PostgreSQL server; it uses generated test certificates and fake storage credentials. It cleans its users/manga/session records, processes, HTTPS service and temporary files on completion. It never contacts production R2.

```bash
npm run build
# Run from the frontend repository; set NEXUS_TEST_API_ROOT if the sibling path differs.
npm run test:e2e:full
```

For a full local check run `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:session`, `npm run test:browser`, and `npm run test:e2e:full`. The real-Nest auth contract suite `test:session:backend` additionally expects the separately migrated `bff_api_test` as documented above. The existing backend source, local application data and production deployment remain untouched.

Remaining operator work: provision the dedicated BFF database/role and protected secrets, run the migration job, verify the real reverse proxy and R2 credentials in staging, then deploy/rollback using the earlier instructions. Those actions are intentionally not performed against the VPS by this implementation.
