# Upload transport review — 2026-12-19

The client fix is implemented and tested locally with a production build. Production resolution remains **unverified through Cloudflare**. No deployment, Cloudflare change, backend source change, production PostgreSQL write or production R2 write was performed.

The reported failed request was `POST /dashboard/manage`, and the reported Security Event was a block by Cloudflare Managed Free Ruleset rule `3114709a3c3b4e3685052c7b251e86aa`, “React - Leaking Server Functions - CVE-2025-55183”. Together with the absence of a NestJS request, this identifies Cloudflare as the rejecting layer for that request. Source inspection confirms that every binary upload previously used a Next.js Server Action on the dashboard. A refresh-token race does not explain this edge block. The exact signature match and reason for intermittent matches cannot be established without the original request and Cloudflare event details. Treat a false positive on legitimate multipart Server Action traffic as an inference, not a demonstrated vulnerability or exploit.

The audit covered repository dependency manifests and lockfile, installed packages, Docker/Compose and CI configuration, application routes and server actions, authentication/session utilities, all upload callers, queue/workspace recovery, and existing tests. Relevant installed Next.js guides were read before implementation and again after the upgrade. Backend upload controllers, validation and storage contracts were inspected read-only to verify compatibility.

| Package | Before: manifest / lock / installed | After: manifest / lock / installed |
| --- | --- | --- |
| Next.js | 16.4.6 | 16.5.3 |
| eslint-config-next | 16.4.6 | 16.5.3 |
| React | 19.3.0 | 19.3.1 |
| React DOM | 19.3.0 | 19.3.1 |

The final versions were checked against npm's stable tags, official releases and maintainer advisories. CVE-2025-55183's original Next.js 16 fix was 16.0.9; the subsequent December security update required 16.0.10 for the related complete DoS fix. React's January update additionally fixes RSC DoS issues in 19.0.4 / 19.1.5 / 19.2.4. The starting versions were already beyond those original fixes; changing this transport is not evidence that the application was vulnerable to CVE-2025-55183. Next.js bundles its own RSC implementation, so upgrading React alone is insufficient. More recent Next.js advisories, including the December 2026 streaming-HEAD advisory affecting versions through 16.5.1, justify upgrading Next.js as well.

Official references:

- [Next.js December 2025 security update](https://nextjs.org/blog/security-update-2025-12-11)
- [React RSC advisory, updated January 2026](https://react.dev/blog/2025/12/11/denial-of-service-and-source-code-exposure-in-react-server-components)
- [Next.js maintainer security advisories](https://github.com/vercel/next.js/security/advisories)
- [Streaming Route Handler HEAD advisory, fixed in 16.5.2](https://github.com/vercel/next.js/security/advisories/GHSA-88fg-wmqf-r2vf)
- [Next.js 16.5.3 release](https://github.com/vercel/next.js/releases/tag/v16.5.3) and [React 19.3.1 release](https://github.com/react/react/releases/tag/v19.3.1)
- [Next.js support policy](https://nextjs.org/support-policy)

The initial npm audit found critical/high Windows command-injection advisories in development dependency `cross-spawn` and a low-severity cache-key advisory in a nested `minimatch`. Compatible lockfile updates installed `cross-spawn` 7.1.2 and the affected nested `minimatch` 11.0.18. Final `npm audit` reports zero known vulnerabilities, and `npm ls --all --omit=optional` reports no dependency-tree errors. This is not an OS/container vulnerability scan or a guarantee against undisclosed vulnerabilities. No new dependency was introduced.

ESLint 9.39.5 is deprecated upstream. It remains a development-only limitation: the installed React and import ESLint plugins declare ESLint 9 compatibility but not ESLint 10. No forced peer overrides or unrelated tooling migration were introduced. Runtime package peer ranges accept the selected Next.js/React versions.

Dockerfile already uses `npm ci`, a standalone multi-stage production build, excluded environment files/build context secrets, and a non-root runtime user. It required no source change. A refreshed local image built from `node:24-bookworm-slim` ran Node 24.24.0, Next.js 16.5.3 and React/React DOM 19.3.1 as UID 1000. The base tag remains mutable; record the image digest for deployment and scan the built image in the normal release process.

The implementation follows the initial audit plan: upgrade compatible stable packages; stream uploads through an authenticated Route Handler; migrate every binary caller; retain lightweight Server Actions and the stateful session model; verify production behavior with isolated services.

Before: browser FormData/File → Next.js Server Action (`POST /dashboard/manage`, action/RSC encoding) → decoded/reconstructed FormData in Next.js → authenticated NestJS upload endpoint → storage/database. New-manga creation and its cover were combined inside one action.

After: browser FormData/File → standard HTTP multipart `POST /api/admin/uploads/mangas/...` → Origin/session/live ADMIN/owner checks → byte-limited stream with backpressure → the same authenticated NestJS endpoint → storage/database. No `Next-Action` header is sent for binary uploads. Only the opaque HttpOnly session cookie travels from the browser; access/refresh tokens stay in the server-side session system. New-manga metadata uses its existing JSON backend contract through a lightweight Server Action, followed by a separate cover request. The UI retains the created record if that cover request fails.

| Browser route beneath `/api/admin/uploads` | Unchanged NestJS method/path | Multipart fields |
| --- | --- | --- |
| `/mangas/:id/cover` | POST `/mangas/:id/cover` | `coverImage` |
| `/mangas/:id/chapters` | POST `/mangas/:id/chapters` | `number`, optional `title`, `images` |
| `/mangas/:id/chapters/import` | POST `/mangas/:id/chapters/import` | `number`, optional `title`, `archive` |
| `/mangas/:id/chapters/:chapterId/pages` | POST same path | `startPage`, `images` |

The Route Handler allowlists these UUID paths. It requires the existing strict Origin check and current opaque session, verifies the live backend account/ADMIN role, and requires an owner ID matching that account for every upload, including covers. NestJS still checks authorization, manga/chapter relationships, multipart fields/counts, file sizes, image signatures, CBZ contents and write constraints. Next.js does not parse/rebuild the multipart body. It limits the wire body to 5 MiB for covers or 80 MiB for chapter/page requests, plus 128 KiB of multipart overhead. Client checks preserve the existing 5 MiB cover, 15 MiB per-page, 100-image and 80 MiB aggregate file limits. The existing backend's larger aggregate allowance is bounded by the new wire cap, without adding a second buffering parser.

The 100 MB Server Action allowance was removed; ordinary actions return to Next.js's default 1 MB limit. Metadata editing, cover-URL updates, classification, users, genres, lists and deletions retain their existing authentication and backend operations. Page upload responses normalize NestJS's `{pages: [...]}` envelope to the array expected by the UI. Page help text now reflects the actual contract: draft chapters only, no overwriting existing page numbers. Backend source was not changed.

XHR supplies file-transfer percentage separately from waiting for server processing. AbortSignal support propagates cancellation through the authenticated fetch utility. Folder “Stop” keeps its existing behavior: finish the current chapter, then leave pending chapters ready. A stream is single-use and is never replayed, including on a recognized backend 401. Existing replayable lightweight requests retain their guarded refresh behavior; queue requests refresh proactively through the existing stateful session service.

Application responses carry `X-Nexus-Upload: 1`, status, sanitized error code/request ID and outcome uncertainty. Recognizable Cloudflare HTML/challenges are reported separately with the Ray ID; application 401/403 remain distinct. Network loss, cancellation after sending, malformed responses and server failures are uncertain. An unrecognized gateway response is also uncertain. There is no automatic binary retry. Existing queue preflight/reconciliation skips confirmed chapters, pauses on auth failures, and keeps absent uncertain writes blocked. A chapter missing from a later list does not prove that its earlier request cannot still complete. Page/cover uncertainty requires inspecting current server state before any manual resubmission. Browser reload still loses selected File objects and in-memory queue state; cross-reload durable upload jobs/idempotency would require a separate backend design.

Files added:

- `src/app/api/admin/uploads/[...target]/route.ts`
- `src/lib/admin-upload.ts`
- `tests/admin-upload.test.mjs`
- `docs/upload-transport-review.md`

Files changed:

- `package.json`, `package-lock.json`, `next.config.ts`, `README.md`
- `src/lib/admin.ts`, `src/lib/session/authenticated-fetch.ts`
- `src/components/admin-manager.tsx`, `src/components/chapter-manager.tsx`, `src/components/folder-importer.tsx`
- `tests/auth.test.mjs`, `tests/session/session.test.mjs`, `tests/browser/session.test.mjs`, `tests/browser/full-stack.e2e.mjs`

No files were deleted. Removed code includes binary Server Action implementations, the cover upload embedded in manga creation, and the oversized action-body configuration. `src/lib/upload-queue.ts` and the persistent upload workspace were reviewed and retained; their existing reconciliation policy fits the new transport.

Validation used `next build` and `next start`, not `next dev`. Tests ran against a disposable loopback PostgreSQL container, dedicated `*_test` databases, a real local NestJS build, browser fixtures and an ephemeral local HTTPS object-storage server. They never used a production database or R2 bucket. The backend process was started from its existing compiled build; its source was not modified.

| Check | Result |
| --- | --- |
| `npm test` | 91 tests passed, including multipart contracts, owner/role denial, size limits without Content-Length, error classification, cancellation and no replay |
| `npm run test:session` | 31 tests passed, including stateful rotation, upload CSRF, cancellation, expiry, account ownership and queue resume |
| Production browser session suite | 4 tests passed, including interrupted backend responses and browser connection loss |
| `npm run test:browser` | All 10 reader/session/browser tests passed on the final complete run |
| `npm run test:e2e:full` | 4 tests passed: queue expiry/revocation/re-login/resume; cover/single chapter/CBZ/draft pages and denials; consecutive large uploads; new-manga cover failure/replacement without duplicate manga |
| `npm run lint`, `npm run typecheck`, `npm run build` | Passed |
| `npm audit`, dependency tree, `git diff --check` | Zero known vulnerabilities; no tree errors; clean whitespace |
| Local Docker production build and `scripts/image-smoke.sh` | Passed; restricted session-store role and non-root runtime verified |

An initial broader browser run timed out in the existing offscreen hero-animation check while Docker builds and large uploads ran concurrently. That check passed in isolation and all 10 browser tests passed on the complete rerun without that concurrent load. No animation code or timeout was changed.

One production run sent sixteen consecutive 8 MiB files. Next.js RSS samples were approximately 206–233 MiB during warm-up, then 191–229 MiB; the later batch did not add another file-sized allocation per request. This supports bounded streaming for the tested workload. It is not a long-duration or high-concurrency capacity guarantee. The browser retains selected source files by design, and NestJS still buffers within its existing upload limits.

To reproduce locally, use a fresh disposable PostgreSQL instance on loopback port 5559 with database `bff_session_test` and the test-only credentials in the test harness. Alternatively set `NEXUS_SESSION_TEST_DATABASE_URL` to an isolated database ending in `_test`. Install Chromium, build this client and ensure the existing backend compiled build is available at `../nexus-manga-api` (override with `NEXUS_TEST_API_ROOT`). Run the checks above. Run the session database suite before browser suites; do not rebuild `.next` while production browser tests are using it. The full-stack harness creates its own separate API/session test databases and local storage endpoint.

Operator rollout procedure (not executed):

1. Record the current deployment/image digest and choose a known security-patched rollback image. Pause queues and finish/reconcile active writes; preserve upload reports before refreshing tabs.
2. Build an immutable release image from this tree with a refreshed Node 24 base, run the checks and image scan, and record its digest. No backend deployment, session migration or authentication-model change is needed.
3. First run through a Cloudflare-proxied staging hostname with the same effective managed rules, using an isolated backend database/session store and non-production storage bucket. Set `NEXUS_SESSION_ORIGIN` to that exact public origin; keep all managed WAF rules enabled.
4. With isolated data, repeat covers, individual/folder chapters, CBZ, draft pages, expiration/re-login, interrupted requests, repeated uploads and resume. Verify multipart requests use `/api/admin/uploads/...` without `Next-Action`; correlate browser status/Ray IDs, Cloudflare Security Events and origin/backend request IDs. Confirm no repeated block from rule `3114709a3c3b4e3685052c7b251e86aa`, and verify that rejected auth/CSRF requests never perform writes.
5. Deploy the approved image through the existing release process. For an externally managed Compose release, set `NEXUS_IMAGE` to its immutable image reference and use the existing deployment procedure to replace only `web`. Do not run production upload smoke tests against production PostgreSQL/R2 under this task's constraints. Gather real Cloudflare evidence for the deployed public route before declaring the incident resolved. Refresh old browser tabs after queues are safe so they use the new action IDs and upload client.

Rollback procedure (not executed): pause/reconcile active writes, restore the recorded security-patched image reference for `web`, recreate that service using the existing release process, verify session health, and refresh clients. There are no schema or data migrations to reverse. Do not restore an image with known framework vulnerabilities; if the previous transport must return, rebuild it on the patched dependency versions. Do not automatically replay uncertain requests during rollback. The old Server Action transport can encounter the original Cloudflare block again.

Cloudflare/operator review remains necessary. Confirm the new path is routed to Next.js, Origin is preserved, upload responses are not rewritten/cached, and reverse proxies permit the bounded body size. Cloudflare documents a 100 MB Free/Pro upload maximum, but the zone's configured maximum can be lower; inspect the actual setting. Its documented default read timeout is 125 seconds and write timeout is 30 seconds, which can interrupt a request before this application's 180-second upstream/200-second browser timeouts. Such errors remain uncertain and must be reconciled. See [Cloudflare 413 documentation](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/4xx-client-error/error-413/) and [524 documentation](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/error-524/).

No WAF exemption is required by this change or was configured. If legitimate multipart requests still match the managed rule, collect redacted request metadata, timestamps, Ray IDs, rule ID and deployed versions for Cloudflare review. Do not disable the WAF, skip the managed ruleset for dashboard/API routes, expose the backend directly, or remove authentication/authorization checks. A framework patch does not guarantee that a managed WAF signature will stop matching legitimate traffic.
