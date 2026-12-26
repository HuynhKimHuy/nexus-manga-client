# Stateless RS256 validation and local 503 fix — 2026-12-26

## Actual cause

`/auth/login` succeeded at the existing local Nest backend. The BFF then encrypted both credentials and inserted its own session. The configured local `nexus_bff_sessions` database had only migration 001, whose `backend_session_id` column was still NOT NULL. A diagnostic INSERT inside a transaction that was always rolled back reproduced PostgreSQL SQLSTATE `23502`, table `bff_session.sessions`, column `backend_session_id`. `SessionService.create` had hidden that exception behind `SessionCreationFailed`.

The runtime database connection and INSERT/DELETE privileges were valid. The configured encryption key was valid base64 for 32 bytes, and the browser test confirmed encryption/decryption with it. `NEXUS_SESSION_MIGRATION_URL` was unset, so preparing migration 002 in the previous change had not updated the running local schema.

Migration 002 was applied through the database owner to the dedicated local BFF database with an explicit database guard and transaction/advisory lock. It only removed NOT NULL from the legacy column and recorded version 2. Existing session row count was **1 before and 1 after**. No table was dropped, no existing data deleted, and no backend source, backend session tables, production service or deployment was changed.

## Container login regression and resolution

The running local `nexus-manga-client-web-1` container still used image `93966f6b...`, while the rebuilt production tag pointed to `cf48bb6c...`. Inspection of the running bundle confirmed legacy `.sid` reads, no `tokenUse` validation, no new schema diagnostics and no migration 002. Its health endpoint returned 200 because the database SELECT worked; this did not establish compatibility with the new JWT contract. Both PostgreSQL and backend were reachable from the container.

The browser test against that existing container reproduced the login failure. Recreating only the local FE service with the new image fixed it; the exact same browser test then passed login, same-token/fixed-expiry refresh and logout through the running container. Docker health is healthy, the container image ID matches the built tag, and auth logs report `SessionCreated`, `RefreshSucceeded` and `SessionDeleted`. Backend/DB services and existing data were not restarted or changed.

The local-only command used to replace the FE container was:

```bash
docker compose --env-file .env --env-file .env.local -f compose.yaml -f compose.host.yaml up -d --no-deps --force-recreate --wait web
```

To test an already running local FE container instead of spawning a separate Next process:

```bash
NEXUS_LOCAL_SESSION_E2E=1 NEXUS_LOCAL_SESSION_EXTERNAL=1 NEXUS_LOCAL_SESSION_ORIGIN=http://localhost:3001 npm run test:session:local
```

Building an image does not replace containers that are already running. After replacement, reload open browser tabs before submitting a form so they load the new Server Action references.

## Verification

| Check | Result |
| --- | --- |
| `npm test` | 105 passed, including readiness regression for legacy NOT NULL |
| `npm run test:session:stateless` | 11 passed; includes safe reporting of the real 23502 failure |
| `npm run session:health` | Ready against the configured local PostgreSQL store after migration |
| Local browser E2E | Passed: Chromium -> built production Next -> existing local RS256 Nest -> local BFF PostgreSQL |
| `npm run typecheck` | Passed |
| `npm run lint` | Passed |
| `npm run build` | Passed |
| `git diff --check` | Passed |

The real local E2E registers a new test account through the local backend API and signs in through the actual Next login UI. It confirms an opaque Secure/HttpOnly/Lax cookie, an encrypted BFF session whose legacy backend ID is NULL, RS256 access claims without `sid`, and an exact match between persisted session expiry and refresh JWT `exp`. It ages only that new BFF session's refresh-preflight timestamp to trigger the real backend refresh immediately; it does not wait for the production access TTL to expire. Refresh preserves the original JWT, session cookie and deadline. Logout removes the test BFF row and browser cookie. JWTs/passwords are absent from browser storage, action responses and captured server logs. Existing BFF rows are untouched; the backend test account is retained rather than deleting backend data.

Run explicitly on loopback services with the configured dedicated BFF store:

```bash
NEXUS_LOCAL_SESSION_E2E=1 npm run test:session:local
```

The broader PostgreSQL/browser suites with bulk database cleanup were not run. The local E2E never truncates a table and only deletes its own newly created BFF session. Older encrypted sessions still require login again because encryption AAD no longer includes backend `sid`.

---

# Historical validation record — 2026-12-18

This record covers the previous stateful backend. It does not establish compatibility with the stateless RS256 backend introduced later. Current contract and validation instructions are in [server-side-sessions.md](server-side-sessions.md).

Frontend branch: `feat/server-side-session`, based on `7ca6fa9`. The implementation and validation are recorded on this branch. Backend source and its pre-existing uncommitted upload/diagnostics changes are preserved. No VPS connection, production migration or deployment occurred.

## Actual results

| Check | Result |
| --- | --- |
| Frontend `npm test` | 87 passed |
| Frontend `npm run test:session` | 30 passed; real PostgreSQL 18, restricted runtime role |
| Frontend `npm run test:session:backend` | 3 passed; real Nest, separate application test DB, JWT TTL 2 seconds |
| Auth/upload Playwright (`node --test tests/browser/session.test.mjs`) | 3 passed against a real Next production server and PostgreSQL; backend contract fixture |
| Complete frontend browser suite | 9 passed, none skipped, including the corrected reader resize regression |
| Full stack `npm run test:e2e:full` | 1 passed; real Next/Nest/PostgreSQL/S3 SDK, local HTTPS storage transport |
| Frontend lint / typecheck / production build | Passed |
| Backend `npm test` | 684 passed |
| Backend PostgreSQL e2e (`RUN_DB_TESTS=1 npm run test:e2e`) | 86 passed; none skipped |
| Backend lint / typecheck / production build | Passed |
| Docker production image build | Passed using Node 24 image |
| Migration job inside production image | Passed |
| Image readiness + CLI health using restricted DB role | Passed |
| Compose with backend network and migration overlay | Configuration validated |
| SQL rollback/reapply/idempotent up | Passed; unrelated sentinel table preserved |
| `git diff --check` | Passed |

## Evidence and coverage

- The real Nest reproduction sends the same refresh cookie concurrently, receives one 200 and one 401, and observes `revoked_at` on a still-live backend session. This reproduces the code path consistent with the supplied production timeline, without accessing production logs/data.
- 10 and 100 callers across four independent pools share exactly one replacement. Four independent OS processes with 25 callers each also produce exactly one refresh. A late request and delayed rejection for the prior version do not rotate again.
- With real Nest and a 2-second JWT, 100 BFF callers across four pools create exactly two backend refresh rows (original plus one replacement), leave the backend session active, and return the correct user. Repeated real expirations continue to authenticate.
- Two accounts and 100 concurrent callers retain their own subject/backend session. Swapped ciphertext and changed AES-GCM context fail closed. No tokens appear in browser responses, browser-readable cookies or captured session logs.
- Tests cover login/logout, Secure/HttpOnly/Lax cookie, removal of legacy token cookies, CSRF, access/refresh expiry, revocation, database/HTTP outages, timeout/disconnect after rotation, crash/stale claim, completion write failure, lost database acknowledgement, logout racing refresh and stale completion rejection.
- Structured guard 401 permits exactly one replay before any write; unknown 401, timeout, network and 5xx writes are not automatically retried. Uncertain uploads remain blocked until their result is known.
- Browser upload test selects five chapter folders, uploads two, revokes the session, signs in again through client navigation and completes the remaining chapters using preserved File objects/results. Exactly five chapters with one page each exist in the fixture; previously completed chapters are not resent. Existing Nest multipart e2e tests exercise actual chapter/page database behavior with mocked object storage.
- Rollback removes only `bff_session.sessions`/schema. Runtime role cannot create/drop schema objects or access the migration journal. No application database or existing backend sessions are changed by the BFF migration.

## Reader resize correction and full end-to-end coverage

The previous line-110 reader failure was reproduced on unmodified HEAD: spread layout rounded requested page 250 to spread start 249, then portrait mode resumed 249. The correction retains the requested reading page across layout changes and uses the engine's actual orientation to track visible pages. The browser regression now waits for the two-page layout itself before rotating back. The complete browser suite passes 9/9, including this scenario, without retries or skipped tests.

The full-stack test additionally runs the browser upload flow through the real production Next server and real Nest on isolated PostgreSQL databases with a generated, trusted HTTPS S3 test endpoint. It performs actual multipart uploads through the storage SDK and actual chapter/page database writes. It verifies two-second JWT expirations, mid-upload revocation, switching to another admin account, hidden/preserved upload progress, reauthentication as the original owner, five completed chapters, ten distinct pages, exactly ten object PUTs, unchanged previously completed chapter IDs, final logout, and reading the uploaded chapter/images anonymously. Only the external storage service is substituted; no production bucket/VPS is contacted.

Cross-tab auth changes are tested without reload. A stale upload actor is also tested directly against the Server Action: a new account cookie cannot cause an old owner's chapter/page upload to be sent. No additional Nest token storage or backend source change is part of this follow-up.

Actual remote R2 credentials, VPS capacity and production reverse-proxy limits remain operator/staging validation items. All processes and files created by the full-stack test are cleaned at completion.

## Files changed

- [`.env.example`](../.env.example)
- [`.env.production.example`](../.env.production.example)
- [`Dockerfile`](../Dockerfile)
- [`compose.session-migrate.yaml`](../compose.session-migrate.yaml)
- [`compose.yaml`](../compose.yaml)
- [`docs/server-side-sessions-validation.md`](../docs/server-side-sessions-validation.md)
- [`docs/server-side-sessions.md`](../docs/server-side-sessions.md)
- [`migrations/session/001.down.sql`](../migrations/session/001.down.sql)
- [`migrations/session/001.up.sql`](../migrations/session/001.up.sql)
- [`package-lock.json`](../package-lock.json)
- [`package.json`](../package.json)
- [`scripts/session-health.mjs`](../scripts/session-health.mjs)
- [`scripts/session-migrate.mjs`](../scripts/session-migrate.mjs)
- [`src/app/api/session-health/route.ts`](../src/app/api/session-health/route.ts)
- [`src/components/auth-provider.tsx`](../src/components/auth-provider.tsx)
- [`src/components/book-reader.tsx`](../src/components/book-reader.tsx)
- [`src/components/chapter-manager.tsx`](../src/components/chapter-manager.tsx)
- [`src/components/folder-importer.tsx`](../src/components/folder-importer.tsx)
- [`src/components/upload-workspace.tsx`](../src/components/upload-workspace.tsx)
- [`src/lib/admin.ts`](../src/lib/admin.ts)
- [`src/lib/auth.ts`](../src/lib/auth.ts)
- [`src/lib/session/authenticated-fetch.ts`](../src/lib/session/authenticated-fetch.ts)
- [`src/lib/session/request-session.ts`](../src/lib/session/request-session.ts)
- [`src/lib/session/session.repository.ts`](../src/lib/session/session.repository.ts)
- [`src/lib/session/session.service.ts`](../src/lib/session/session.service.ts)
- [`src/lib/session/token-encryption.ts`](../src/lib/session/token-encryption.ts)
- [`src/lib/session/token.service.ts`](../src/lib/session/token.service.ts)
- [`src/lib/upload-queue.ts`](../src/lib/upload-queue.ts)
- [`tests/auth.test.mjs`](../tests/auth.test.mjs)
- [`tests/browser/full-stack.e2e.mjs`](../tests/browser/full-stack.e2e.mjs)
- [`tests/browser/reader-performance.test.mjs`](../tests/browser/reader-performance.test.mjs)
- [`tests/browser/session.test.mjs`](../tests/browser/session.test.mjs)
- [`tests/session/backend.e2e.mjs`](../tests/session/backend.e2e.mjs)
- [`tests/session/fixture.mjs`](../tests/session/fixture.mjs)
- [`tests/session/session.test.mjs`](../tests/session/session.test.mjs)
- [`tests/session/worker.mjs`](../tests/session/worker.mjs)
- [`tests/upload-queue.test.mjs`](../tests/upload-queue.test.mjs)
- [`tsconfig.json`](../tsconfig.json)

Architecture, environment, migration/deployment/rollback and repeatable full-stack test instructions are in [server-side-sessions.md](server-side-sessions.md).
