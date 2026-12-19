import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { registerHooks } from 'node:module';
import { AsyncLocalStorage } from 'node:async_hooks';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { backendFixture, userA, userB } from './fixture.mjs';

const adminUrl = process.env.NEXUS_SESSION_TEST_DATABASE_URL ?? 'postgresql://postgres:bff-test-only@127.0.0.1:5559/bff_session_test';
if (!new URL(adminUrl).pathname.endsWith('_test')) throw new Error('Tests require a separate database ending in _test');
const runtimeUrl = new URL(adminUrl); runtimeUrl.username = 'nexus_bff_session'; runtimeUrl.password = 'runtime-test-only';
process.env.NEXUS_SESSION_DATABASE_URL = runtimeUrl.href;
process.env.NEXUS_SESSION_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.NEXUS_SESSION_ORIGIN = 'http://localhost:3001';
const context = new AsyncLocalStorage();
globalThis[Symbol.for('nexus.session.test.context')] = context;
const hooks = registerHooks({ resolve(specifier, ctx, next) {
  if (specifier === 'next/headers') return { url: 'data:text/javascript,' + encodeURIComponent(`
    const current = () => globalThis[Symbol.for('nexus.session.test.context')].getStore();
    export async function cookies() { return current().cookies; }
    export async function headers() { return current().headers; }
  `), shortCircuit: true };
  return next(specifier, ctx);
} });
const { SessionService, sessionHash, sessionCookie } = await import('../../src/lib/session/session.service.ts');
const { SessionRepository, sessionPool } = await import('../../src/lib/session/session.repository.ts');
const { encryptToken, decryptToken } = await import('../../src/lib/session/token-encryption.ts');
const { authenticatedFetch } = await import('../../src/lib/session/authenticated-fetch.ts');
const auth = await import('../../src/lib/auth.ts');
const admin = await import('../../src/lib/admin.ts');
const { POST: uploadRoute } = await import('../../src/app/api/admin/uploads/[...target]/route.ts');
const { runUploadQueue } = await import('../../src/lib/upload-queue.ts');
hooks.deregister();
const db = new pg.Pool({ connectionString: adminUrl, max: 3 });
let backend;
const execute = promisify(execFile);
await db.query(`DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='nexus_bff_session') THEN
 CREATE ROLE nexus_bff_session LOGIN PASSWORD 'runtime-test-only' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; END IF; END $$`);
await execute(process.execPath, ['scripts/session-migrate.mjs', 'up'], { env: { ...process.env, NEXUS_SESSION_MIGRATION_URL: adminUrl } });
const service = () => new SessionService(new SessionRepository(sessionPool()));
const browser = () => {
  const values = new Map(), options = new Map();
  return { values, options, headers: new Headers({ origin: 'http://localhost:3001', host: 'localhost:3001', 'sec-fetch-site': 'same-origin' }),
    cookies: { get: name => values.has(name) ? { value: values.get(name) } : undefined,
      set: (name, value, settings) => { values.set(name, value); options.set(name, settings); }, delete: name => values.delete(name) } };
};
const create = async (user = userA, repo) => {
  const raw = backend.credentials(user);
  const session = await (repo ? new SessionService(repo) : service()).create(backend.response(raw));
  return { ...session, raw };
};
const expireAccess = async id => db.query("UPDATE bff_session.sessions SET access_refresh_at=clock_timestamp()-interval '1 second' WHERE id_hash=$1", [sessionHash(id)]);
const row = async id => (await db.query('SELECT * FROM bff_session.sessions WHERE id_hash=$1', [sessionHash(id)])).rows[0];
async function uploadChapter(form, owner = userA.id) {
  const path = `mangas/${userA.id}/chapters`;
  const request = new Request(`http://localhost:3001/api/admin/uploads/${path}`, { method: 'POST', body: form, headers: { 'x-upload-owner': owner } });
  return (await uploadRoute(request, { params: Promise.resolve({ target: path.split('/') }) })).json();
}
const rejected = value => Response.json({ error: { code: 'UNAUTHORIZED' } }, { status: value });
beforeEach(async () => {
  await backend?.close();
  backend = await backendFixture();
  process.env.NEXUS_API_URL = backend.url;
  await db.query('TRUNCATE bff_session.sessions');
});
after(async () => { await backend?.close(); await sessionPool().end(); await db.end(); });

test('AES-GCM authenticates ciphertext, session/account context and credential type', () => {
  const encrypted = encryptToken('secret-token', 'account:session:refresh');
  assert.notEqual(encrypted, encryptToken('secret-token', 'account:session:refresh'));
  assert.equal(decryptToken(encrypted, 'account:session:refresh'), 'secret-token');
  assert.throws(() => decryptToken(encrypted, 'other:session:refresh'));
  assert.throws(() => decryptToken(encrypted, 'account:session:access'));
  const parts = encrypted.split('.'); const bytes = Buffer.from(parts[3], 'base64url'); bytes[0] ^= 1; parts[3] = bytes.toString('base64url');
  assert.throws(() => decryptToken(parts.join('.'), 'account:session:refresh'));
});

test('login stores only an opaque cookie, hashed ID and encrypted tokens; restore/logout work', async () => {
  const client = browser();
  await context.run(client, async () => {
    assert.equal((await auth.login(userA.email, 'bad')).status, 401);
    const result = await auth.login(userA.email, 'password123');
    assert.equal(result.user.id, userA.id);
    const id = client.values.get(sessionCookie);
    assert.match(id, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(client.values.size, 1);
    assert.equal(client.options.get(sessionCookie).httpOnly, true);
    assert.equal(client.options.get(sessionCookie).sameSite, 'lax');
    assert.equal((await row(id)).id_hash, sessionHash(id));
    assert.ok(!(await row(id)).access_token.includes('header'));
    assert.ok(!JSON.stringify(result).includes('accessToken'));
    assert.equal((await auth.restoreSession()).user.id, userA.id);
    assert.deepEqual(await auth.logout(), {});
    assert.equal(client.values.size, 0);
    assert.equal((await row(id)).refresh_state, 'revoked');
    assert.equal(backend.revokeCalls, 1);
  });
});

test('legacy token cookies are removed during restore and never reused', async () => {
  const client = browser();
  client.values.set('nexus-manga:access', 'legacy-access'); client.values.set('nexus-manga:refresh', 'legacy-refresh');
  await context.run(client, async () => {
    assert.equal((await auth.restoreSession()).status, 401);
    assert.equal(client.values.size, 0);
    assert.equal(backend.refreshCalls, 0);
  });
});

test('ordinary restore does not write cookies or erase a newer opaque session', async () => {
  const session = await create(); const client = browser(); client.values.set(sessionCookie, session.id);
  const deleted = []; const remove = client.cookies.delete;
  client.cookies.delete = name => { deleted.push(name); remove(name); };
  await context.run(client, async () => {
    assert.equal((await auth.restoreSession()).user.id, userA.id);
    assert.deepEqual(deleted, []);
    assert.equal(client.values.get(sessionCookie), session.id);
  });
});

test('production cookie is Secure and identity remains opaque', async () => {
  const previous = process.env.NODE_ENV; process.env.NODE_ENV = 'production';
  try { const client = browser(); await context.run(client, async () => {
    assert.ok((await auth.login(userA.email, 'password123')).user);
    assert.equal(client.options.get(sessionCookie).secure, true);
    assert.equal(client.options.get(sessionCookie).domain, undefined);
  }); } finally { process.env.NODE_ENV = previous; }
});

test('cross-site and missing Origin cannot login, register, restore, logout or mutate', async () => {
  for (const origin of ['https://attacker.example', null]) {
    const client = browser(); if (origin) client.headers.set('origin', origin); else client.headers.delete('origin');
    await context.run(client, async () => {
      assert.equal((await auth.login(userA.email, 'password123')).status, 403);
      assert.equal((await admin.loadAdminCatalog()).status, 403);
      assert.equal((await admin.saveAdminChapter(userA.id, null, new FormData())).status, 403);
      assert.equal((await uploadChapter(new FormData())).status, 403);
      await assert.rejects(auth.register(userA.email, 'password123'), { reason: 'CsrfRejected' });
      await assert.rejects(auth.logout(), { reason: 'CsrfRejected' });
    });
  }
  assert.equal(backend.sessions.size, 0);
});

test('registration validates input and reports API errors without creating a session', async () => {
  const client = browser(); const original = globalThis.fetch;
  await context.run(client, async () => {
    assert.ok((await auth.register('invalid', 'short')).error);
    for (const status of [409, 429, 503]) {
      globalThis.fetch = async () => new Response(null, { status });
      assert.ok((await auth.register(userA.email, 'password123')).error);
    }
    globalThis.fetch = async () => Response.json({ data: {} });
    assert.deepEqual(await auth.register(userA.email, 'password123'), {});
    assert.equal(client.values.size, 0);
  }).finally(() => { globalThis.fetch = original; });
});

for (const count of [10, 100]) test(`${count} simultaneous requests and independent pools rotate exactly once`, async () => {
  const session = await create(); await expireAccess(session.id);
  const pools = Array.from({ length: 4 }, () => new pg.Pool({ connectionString: runtimeUrl.href, max: 3 }));
  try {
    const instances = pools.map(pool => new SessionService(new SessionRepository(pool)));
    const results = await Promise.all(Array.from({ length: count }, (_, index) => instances[index % 4].valid(session.id, randomUUID())));
    assert.equal(backend.refreshCalls, 1);
    assert.equal(new Set(results.map(result => result.token)).size, 1);
    assert.ok(results.every(result => result.version === 1));
    await service().valid(session.id, randomUUID());
    await service().valid(session.id, randomUUID(), 0); // delayed 401 for the prior version
    assert.equal(backend.refreshCalls, 1);
    assert.equal((await row(session.id)).credential_version, 1);
  } finally { await Promise.all(pools.map(pool => pool.end())); }
});

test('four independent processes coordinate 100 refresh callers through PostgreSQL', async () => {
  const session = await create(); await expireAccess(session.id);
  const results = await Promise.all(Array.from({ length: 4 }, () => execute(process.execPath,
    ['--conditions=react-server', 'tests/session/worker.mjs', session.id, '25'], { env: process.env })));
  for (const result of results) assert.ok(JSON.parse(result.stdout).every(value => value.version === 1 && value.userId === userA.id));
  assert.equal(backend.refreshCalls, 1);
});

test('two accounts and 100 callers never exchange access or refresh credentials', async () => {
  const sessions = await Promise.all([create(userA), create(userB)]);
  await Promise.all(sessions.map(session => expireAccess(session.id)));
  const results = await Promise.all(Array.from({ length: 100 }, async (_, index) => {
    const session = sessions[index % 2]; const credential = await service().valid(session.id, randomUUID());
    const claims = JSON.parse(Buffer.from(credential.token.split('.')[1], 'base64url'));
    assert.equal(claims.sub, session.user.id); assert.equal(claims.sid, session.raw.session.sid);
    return credential;
  }));
  assert.equal(backend.refreshCalls, 2);
  assert.notEqual(results[0].token, results[1].token);
});

for (const mode of ['expired', 'disconnect', 'unavailable']) test(`refresh ${mode} never reuses old credentials`, async () => {
  const session = await create(); await expireAccess(session.id); backend.mode = mode;
  await assert.rejects(service().valid(session.id, randomUUID()), { status: 401 });
  await assert.rejects(service().valid(session.id, randomUUID()), { status: 401 });
  assert.equal(backend.refreshCalls, 1);
  assert.equal((await row(session.id)).refresh_state, 'invalid');
  assert.equal((await row(session.id)).refresh_token, null);
});

test('explicit timeout after rotation invalidates the attempt without another refresh', async () => {
  const session = await create(); await expireAccess(session.id);
  const original = globalThis.fetch;
  globalThis.fetch = async (...args) => {
    const response = await original(...args);
    if (String(args[0]).endsWith('/auth/refresh')) throw new DOMException('test', 'TimeoutError');
    return response;
  };
  try { await assert.rejects(service().valid(session.id, randomUUID()), { status: 401 }); }
  finally { globalThis.fetch = original; }
  await assert.rejects(service().valid(session.id, randomUUID()), { status: 401 });
  assert.equal(backend.refreshCalls, 1);
});

test('crash after claim leaves durable state; new instance never takes over the old token', async () => {
  const session = await create(); const repo = new SessionRepository();
  await repo.claim(sessionHash(session.id), 0, randomUUID());
  await db.query("UPDATE bff_session.sessions SET refresh_deadline=clock_timestamp()-interval '1 second' WHERE id_hash=$1", [sessionHash(session.id)]);
  await assert.rejects(service().valid(session.id, randomUUID()), { status: 401 });
  assert.equal(backend.refreshCalls, 0);
  assert.equal((await row(session.id)).failure_reason, 'RefreshOutcomeUnknown');
});

test('backend rotation followed by a database save failure cannot reuse the consumed token', async () => {
  const session = await create(); await expireAccess(session.id);
  class SaveFailure extends SessionRepository { async complete() { throw new Error('test persistence loss'); } }
  await assert.rejects(new SessionService(new SaveFailure()).valid(session.id, randomUUID()), { status: 401 });
  await assert.rejects(service().valid(session.id, randomUUID()), { status: 401 });
  assert.equal(backend.refreshCalls, 1);
  assert.equal(backend.sessions.get(session.raw.session.sid).revoked, true);
});

test('a lost completion acknowledgement never sends the prior refresh token again', async () => {
  const session = await create(); await expireAccess(session.id);
  class AckLost extends SessionRepository { async complete(...args) { await super.complete(...args); throw new Error('test acknowledgement lost'); } }
  await assert.rejects(new SessionService(new AckLost()).valid(session.id, randomUUID()), { status: 401 });
  assert.equal(backend.tokens.get(session.raw.token).used, true);
  assert.equal(backend.sessions.get(session.raw.session.sid).refreshes, 1);
});

test('logout concurrent with refresh cannot resurrect the session', async () => {
  const session = await create(); await expireAccess(session.id); backend.delayMs = 200;
  const refreshing = service().valid(session.id, randomUUID());
  while (backend.refreshCalls === 0) await new Promise(resolve => setTimeout(resolve, 5));
  await service().logout(session.id, randomUUID());
  await assert.rejects(refreshing, { status: 401 });
  assert.equal((await row(session.id)).refresh_state, 'revoked');
  assert.equal((await row(session.id)).refresh_token, null);
  assert.equal(backend.sessions.get(session.raw.session.sid).revoked, true);
});

test('session expiry and backend revocation require login', async () => {
  const expired = await create();
  await db.query("UPDATE bff_session.sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE id_hash=$1", [sessionHash(expired.id)]);
  await assert.rejects(service().valid(expired.id, randomUUID()), { status: 401 });
  const revoked = await create(); revoked.raw.session.revoked = true;
  await assert.rejects(authenticatedFetch({ id: revoked.id, service: service() }, `/users/${userA.id}`), { status: 401 });
  assert.equal((await row(revoked.id)).refresh_state, 'invalid');
});

test('database and protected backend outages preserve ready credentials', async () => {
  const session = await create();
  const broken = new pg.Pool({ connectionString: 'postgresql://none:none@127.0.0.1:1/bff_test', connectionTimeoutMillis: 100 });
  try { await assert.rejects(new SessionService(new SessionRepository(broken)).valid(session.id, randomUUID()), { status: 503 }); }
  finally { await broken.end(); }
  const original = globalThis.fetch; globalThis.fetch = async () => new Response(null, { status: 503 });
  const client = browser(); client.values.set(sessionCookie, session.id);
  try { assert.equal((await context.run(client, auth.restoreSession)).status, 503); }
  finally { globalThis.fetch = original; }
  assert.equal(backend.refreshCalls, 0);
  assert.equal((await row(session.id)).refresh_state, 'ready');
});

test('guard 401 allows exactly one multipart retry; persistent rejection stops', async () => {
  const session = await create(); let sent = 0; const original = globalThis.fetch;
  const body = new FormData(); body.set('number', '1');
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/chapters') && init.method === 'POST' && ++sent === 1) return rejected(401);
    return original(url, init);
  };
  try { assert.equal((await authenticatedFetch({ id: session.id, service: service() }, `/mangas/${userA.id}/chapters`, { method: 'POST', body })).status, 200); }
  finally { globalThis.fetch = original; }
  assert.equal(sent, 2); assert.equal(backend.refreshCalls, 1); assert.equal(backend.writes.size, 1);
  backend.uploadStatus = 401;
  assert.equal((await authenticatedFetch({ id: session.id, service: service() }, `/mangas/${userA.id}/chapters`, { method: 'POST', body })).status, 401);
  assert.equal((await row(session.id)).refresh_state, 'invalid');
});

test('unrecognized 401, network errors and 5xx writes are never retried', async () => {
  const session = await create(); const original = globalThis.fetch;
  for (const mode of ['401', '503', 'network']) {
    let calls = 0;
    globalThis.fetch = async () => { calls++; if (mode === 'network') throw new TypeError('test network loss'); return new Response(null, { status: Number(mode) }); };
    try {
      const promise = authenticatedFetch({ id: session.id, service: service() }, `/mangas/${userA.id}/chapters`, { method: 'POST', body: new FormData() });
      if (mode === 'network') await assert.rejects(promise); else assert.equal((await promise).status, Number(mode));
      assert.equal(calls, 1);
    } finally { globalThis.fetch = original; }
  }
  assert.equal(backend.refreshCalls, 0);
});

test('caller cancellation reaches the backend fetch and never replays a single-use stream', async () => {
  const session = await create(); const original = globalThis.fetch;
  const controller = new AbortController(); let calls = 0, observed;
  globalThis.fetch = async (_url, init) => {
    calls++; observed = init.signal;
    assert.equal(init.duplex, 'half');
    return new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true }));
  };
  try {
    const pending = authenticatedFetch({ id: session.id, service: service() }, `/mangas/${userA.id}/chapters`, {
      method: 'POST', body: new ReadableStream(), signal: controller.signal,
    });
    while (!observed) await new Promise(resolve => setTimeout(resolve, 1));
    controller.abort();
    await assert.rejects(pending, { name: 'AbortError' }); assert.equal(calls, 1); assert.equal(observed.aborted, true);
  } finally { globalThis.fetch = original; }
});

test('upload queue spans repeated expirations, pauses, logs in again and resumes without duplicates', async () => {
  const client = browser(); let entries = {}; const chapters = [1,2,3,4,5].map(number => ({ number: String(number) }));
  await context.run(client, async () => {
    await auth.login(userA.email, 'password123');
    let uploads = 0;
    const options = { chapters, entries, shouldStop: () => false, update: next => { entries = next; },
      loadExisting: () => admin.loadAdminChapters(userA.id),
      upload: async chapter => {
        const id = client.values.get(sessionCookie); await expireAccess(id);
        if (++uploads === 3) backend.sessions.get((await row(id)).backend_session_id).revoked = true;
        const body = new FormData(); body.set('number', chapter.number); body.set('images', new File(['test'], '1.png', { type: 'image/png' }));
        return uploadChapter(body);
      } };
    const first = await runUploadQueue(options);
    assert.equal(first.entries['1'].state, 'success'); assert.equal(first.entries['2'].state, 'success');
    assert.equal(first.entries['3'].status, 401); assert.equal(uploads, 3);
    await auth.login(userA.email, 'password123');
    await runUploadQueue({ ...options, entries: first.entries });
    assert.equal(backend.writes.size, 5); assert.equal(uploads, 6);
    assert.ok([...backend.writes.values()].every(value => value.pageCount === 1));
  });
});

test('login persistence failure revokes issued backend credentials without setting a cookie', async () => {
  class InsertFailure extends SessionRepository { async insert() { throw new Error('test write failure'); } }
  const raw = backend.credentials(userA);
  await assert.rejects(new SessionService(new InsertFailure()).create(backend.response(raw)), { status: 503 });
  assert.equal(raw.session.revoked, true);
});

test('session/account ciphertext swaps fail closed without sending a refresh request', async () => {
  const first = await create(userA); const other = await create(userB);
  await db.query('UPDATE bff_session.sessions SET access_token=$2 WHERE id_hash=$1', [sessionHash(first.id), (await row(other.id)).access_token]);
  await assert.rejects(service().valid(first.id, randomUUID()), { status: 401 });
  assert.equal(backend.refreshCalls, 0);
  assert.equal((await row(first.id)).refresh_state, 'invalid');
  assert.equal((await service().valid(other.id, randomUUID())).row.user_id, userB.id);
});

test('expired attempt cannot persist credentials after another instance invalidates it', async () => {
  const session = await create(); const repo = new SessionRepository(); const attempt = randomUUID();
  const claimed = await repo.claim(sessionHash(session.id), 0, attempt);
  await db.query("UPDATE bff_session.sessions SET refresh_deadline=clock_timestamp()-interval '1 second' WHERE id_hash=$1", [sessionHash(session.id)]);
  await assert.rejects(service().valid(session.id, randomUUID()), { status: 401 });
  assert.equal(await repo.complete(claimed, attempt, 'new-access', 'new-refresh', new Date(Date.now()+60000), new Date(Date.now()+30000)), false);
});

test('safe diagnostics contain request context and exclude secrets even on network failure', async () => {
  const session = await create(); const captured = []; const info = console.info; const original = globalThis.fetch;
  console.info = (...args) => captured.push(JSON.stringify(args));
  globalThis.fetch = async () => { throw new TypeError('test-secret-do-not-log'); };
  try { await assert.rejects(authenticatedFetch({ id: session.id, service: service() }, `/mangas/${userA.id}/chapters`, { method: 'POST', body: new FormData() })); }
  finally { globalThis.fetch = original; console.info = info; }
  const output = captured.join('');
  assert.match(output, /requestId/); assert.match(output, /NetworkOutcomeUnknown/);
  for (const secret of [session.id, session.raw.token, session.raw.data.accessToken, 'test-secret-do-not-log', process.env.NEXUS_SESSION_ENCRYPTION_KEY, 'Authorization', 'Bearer']) assert.ok(!output.includes(secret));
});

test('a stale upload owner cannot write with the account cookie changed by another tab', async () => {
  const first = await create(userA); const other = await create(userB);
  const client = browser(); client.values.set(sessionCookie, other.id);
  await context.run(client, async () => {
    const payload = new FormData(); payload.set('number', '1'); payload.set('images', new File(['test'], '1.png', { type: 'image/png' }));
    const blocked = await uploadChapter(payload, first.user.id);
    assert.equal(blocked.status, 401); assert.equal(blocked.code, 'UPLOAD_ACCOUNT_CHANGED');
    assert.equal(backend.writes.size, 0);
    client.values.set(sessionCookie, first.id);
    assert.ok((await uploadChapter(payload, first.user.id)).data);
    assert.equal(backend.writes.size, 1);
  });
});

test('restricted role has DML only and rollback/reapply changes only BFF objects', async () => {
  assert.equal((await sessionPool().query("SELECT has_schema_privilege(current_user,'bff_session','CREATE') AS allowed")).rows[0].allowed, false);
  await assert.rejects(sessionPool().query('CREATE TABLE public.forbidden_test(id integer)'), { code: '42501' });
  await assert.rejects(sessionPool().query('DROP TABLE bff_session.sessions'), { code: '42501' });
  await assert.rejects(sessionPool().query('SELECT * FROM public.bff_schema_migrations'), { code: '42501' });
  await db.query('CREATE TABLE IF NOT EXISTS public.rollback_sentinel(id integer)');
  await db.query('INSERT INTO public.rollback_sentinel VALUES (1)');
  for (const direction of ['down', 'up', 'up']) await execute(process.execPath, ['scripts/session-migrate.mjs', direction], { env: { ...process.env, NEXUS_SESSION_MIGRATION_URL: adminUrl } });
  assert.equal((await db.query('SELECT count(*) FROM public.rollback_sentinel')).rows[0].count, '1');
  await db.query('DROP TABLE public.rollback_sentinel');
});
