import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { registerHooks } from 'node:module';
import { randomUUID } from 'node:crypto';
import { backendFixture, userA, userB, jwt } from './fixture.mjs';
import { SessionService, sessionHash, sessionCookie } from '../../src/lib/session/session.service.ts';
import { accessClaims, readCredentials, tokenRequest } from '../../src/lib/session/token.service.ts';
import { authenticatedFetch, authenticatedUser } from '../../src/lib/session/authenticated-fetch.ts';
import { SessionRepository } from '../../src/lib/session/session.repository.ts';

class MemoryRepository {
  rows = new Map();
  async insert(row) { this.rows.set(row.id_hash, structuredClone(row)); }
  async find(hash) {
    const row = this.rows.get(hash);
    if (row && row.expires_at <= new Date()) await this.invalidate(hash, 'SessionExpired');
    return structuredClone(this.rows.get(hash));
  }
  async claim(hash, version, attempt) {
    const row = this.rows.get(hash);
    if (!row || row.credential_version !== version || row.refresh_state !== 'ready') return;
    Object.assign(row, { refresh_state: 'refreshing', refresh_attempt_id: attempt });
    return structuredClone(row);
  }
  async complete(row, attempt, access, refresh, expires, refreshAt) {
    const current = this.rows.get(row.id_hash);
    if (!current || current.credential_version !== row.credential_version || current.refresh_attempt_id !== attempt || current.refresh_state !== 'refreshing') return false;
    Object.assign(current, { access_token: access, refresh_token: refresh, access_expires_at: expires, access_refresh_at: refreshAt, credential_version: row.credential_version + 1, refresh_state: 'ready', refresh_attempt_id: null });
    return true;
  }
  async invalidate(hash, reason, version, attempt) {
    const row = this.rows.get(hash);
    if (row && (version === undefined || row.credential_version === version) && (attempt === undefined || row.refresh_attempt_id === attempt)) Object.assign(row, { refresh_state: 'invalid', access_token: null, refresh_token: null, failure_reason: reason });
  }
  async revoke(hash) { this.rows.delete(hash); }
}
const state = { cookies: new Map(), options: new Map() };
globalThis[Symbol.for('nexus.stateless.test')] = state;
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'next/headers') return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(`
    const state = globalThis[Symbol.for('nexus.stateless.test')];
    export async function cookies() { return { get: name => state.cookies.has(name) ? { value: state.cookies.get(name) } : undefined, set: (name, value, options) => { state.cookies.set(name, value); state.options.set(name, options); }, delete: name => state.cookies.delete(name) }; }
    export async function headers() { return new Headers({ origin: 'http://localhost:3001', host: 'localhost:3001' }); }
  `) };
  return next(specifier, context);
} });
const auth = await import('../../src/lib/auth.ts');
const admin = await import('../../src/lib/admin.ts');
hooks.deregister();
// Actions use the real SessionService and request/cookie helpers, with only storage replaced.
const original = SessionRepository.prototype;
const methods = ['insert', 'find', 'claim', 'complete', 'invalidate', 'revoke'];
const saved = new Map(methods.map(name => [name, original[name]]));
for (const name of methods) original[name] = function (...args) { return state.repository[name](...args); };
process.env.NEXUS_SESSION_DATABASE_URL = 'postgresql://unused:unused@127.0.0.1:1/unused';
process.env.NEXUS_SESSION_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.NEXUS_SESSION_ORIGIN = 'http://localhost:3001';
let backend, repository, service;
beforeEach(async () => {
  await backend?.close();
  backend = await backendFixture();
  process.env.NEXUS_API_URL = backend.url;
  repository = state.repository = new MemoryRepository();
  service = new SessionService(repository);
  state.cookies.clear(); state.options.clear();
});
after(async () => { await backend?.close(); for (const [name, method] of saved) original[name] = method; });
const create = async (user = userA) => service.create(backend.response(backend.credentials(user)));
const expire = id => { const row = repository.rows.get(sessionHash(id)); row.access_refresh_at = new Date(0); row.access_expires_at = new Date(0); };

test('RS256 access claims require access use, subject, issued-at and expiry without sid', () => {
  const token = jwt(userA);
  assert.equal(JSON.parse(Buffer.from(token.split('.')[0], 'base64url')).alg, 'RS256');
  assert.equal(accessClaims(token).userId, userA.id);
  const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));
  assert.equal(Object.hasOwn(claims, 'sid'), false);
  for (const change of [{ tokenUse: 'refresh' }, { tokenUse: undefined }, { sub: 'invalid' }, { iat: undefined }, { iat: claims.exp }, { exp: 0 }]) {
    assert.throws(() => accessClaims(`header.${Buffer.from(JSON.stringify({ ...claims, ...change })).toString('base64url')}.signature`));
  }
});

test('login/restore/logout use only an opaque HttpOnly BFF cookie and delete local session', async () => {
  assert.equal((await auth.login(userA.email, 'wrong')).status, 401);
  const result = await auth.login(userA.email, 'password123');
  assert.equal(result.user.id, userA.id);
  assert.ok(!JSON.stringify(result).includes('accessToken'));
  const id = state.cookies.get(sessionCookie);
  assert.match(id, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(state.options.get(sessionCookie).httpOnly, true);
  const row = await repository.find(sessionHash(id));
  assert.equal(Object.hasOwn(row, 'backend_session_id'), false);
  assert.equal((await auth.restoreSession()).user.id, userA.id);
  assert.deepEqual(await auth.logout(), {});
  assert.equal(state.cookies.size, 0); assert.equal(repository.rows.size, 0);
  assert.equal(backend.revokeCalls, 0);
  await assert.rejects(service.valid(id, randomUUID()), { status: 401 });
});

test('expired access triggers one refresh across concurrent requests and preserves refresh expiry/token', async () => {
  const raw = backend.credentials(userA), session = await service.create(backend.response(raw));
  const expires = session.expires.getTime(); expire(session.id);
  const results = await Promise.all(Array.from({ length: 20 }, () => service.valid(session.id, randomUUID())));
  assert.equal(backend.refreshCalls, 1); assert.ok(results.every(result => result.version === 1));
  assert.equal((await repository.find(sessionHash(session.id))).expires_at.getTime(), expires);
  await service.valid(session.id, randomUUID(), 0); assert.equal(backend.refreshCalls, 1);
  // Same refresh JWT can be sent repeatedly, and the backend omits user on refresh.
  for (let index = 0; index < 2; index++) {
    const fresh = await readCredentials(await tokenRequest('/auth/refresh', {}, randomUUID(), raw.token));
    assert.equal(fresh.refresh, raw.token); assert.equal(fresh.expires.getTime(), expires); assert.equal(fresh.user, undefined);
  }
  assert.equal((await authenticatedFetch({ id: session.id, service }, `/users/${userA.id}`)).status, 200);
});

test('actual access JWT expiration is refreshed before backend request', async () => {
  await backend.close(); backend = await backendFixture({ ttl: 1 }); process.env.NEXUS_API_URL = backend.url;
  const session = await create(); await new Promise(resolve => setTimeout(resolve, 1100));
  assert.equal((await authenticatedUser({ id: session.id, service })).id, userA.id);
  assert.equal(backend.refreshCalls, 1);
});

test('refresh rejects changed subject, token or fixed expiry', async () => {
  for (const change of ['subject', 'token', 'expiry']) {
    const session = await create(); expire(session.id);
    const fetch = globalThis.fetch;
    globalThis.fetch = async (...args) => {
      const response = await fetch(...args);
      if (!String(args[0]).endsWith('/auth/refresh')) return response;
      const body = await response.json();
      let cookie = response.headers.getSetCookie()[0];
      if (change === 'subject') body.data.accessToken = jwt(userB);
      if (change === 'token') cookie = cookie.replace(/refreshToken=[^;]+/, 'refreshToken=unexpected');
      if (change === 'expiry') cookie = cookie.replace(/Expires=[^;]+/, `Expires=${new Date(Date.now() + 172800000).toUTCString()}`);
      return Response.json(body, { headers: { 'Set-Cookie': cookie } });
    };
    try { await assert.rejects(service.valid(session.id, randomUUID()), { reason: 'CredentialIdentityMismatch' }); }
    finally { globalThis.fetch = fetch; }
  }
});

test('logout racing refresh cannot recreate deleted BFF session', async () => {
  const session = await create(); expire(session.id); backend.delayMs = 100;
  const pending = service.valid(session.id, randomUUID());
  while (!backend.refreshCalls) await new Promise(resolve => setTimeout(resolve, 5));
  await service.logout(session.id, randomUUID());
  await assert.rejects(pending, { status: 401 }); assert.equal(repository.rows.size, 0);
});

test('admin authorization reads live backend role after login and refresh', async () => {
  await auth.login(userA.email, 'password123');
  assert.equal((await admin.loadAdminChapters(userA.id)).error, undefined);
  backend.accounts.get(userA.id).user.role = 'USER';
  expire(state.cookies.get(sessionCookie));
  assert.equal((await admin.loadAdminChapters(userA.id)).status, 403);
  assert.equal((await auth.restoreSession()).user.role, 'USER');
  backend.accounts.get(userA.id).user.status = 'BANNED';
  expire(state.cookies.get(sessionCookie));
  assert.equal((await auth.restoreSession()).status, 403);
});

test('logout clears browser cookie even when BFF deletion fails and reports storage failure', async () => {
  await auth.login(userA.email, 'password123');
  repository.revoke = async () => { throw new Error('storage unavailable'); };
  assert.ok((await auth.logout()).error); assert.equal(state.cookies.size, 0);
});

test('session diagnostics exclude credentials and opaque session IDs', async () => {
  const raw = backend.credentials(userA), session = await service.create(backend.response(raw));
  const captured = [], info = console.info;
  console.info = (...args) => captured.push(JSON.stringify(args));
  try {
    expire(session.id);
    await authenticatedUser({ id: session.id, service });
    await service.logout(session.id, randomUUID());
  } finally { console.info = info; }
  const logs = captured.join('');
  assert.match(logs, /RefreshSucceeded/);
  for (const secret of [raw.data.accessToken, raw.token, session.id, process.env.NEXUS_SESSION_ENCRYPTION_KEY]) assert.ok(!logs.includes(secret));
});

test('repository insert omits backend session identity and logout deletes only the selected BFF row', async () => {
  const session = await create();
  const row = await repository.find(sessionHash(session.id));
  const queries = [];
  const repo = new SessionRepository({ query: async (sql, values) => { queries.push({ sql, values }); return { rows: [], rowCount: 1 }; } });
  await saved.get('insert').call(repo, row);
  await saved.get('revoke').call(repo, row.id_hash);
  assert.ok(!queries[0].sql.includes('backend_session_id'));
  assert.equal(queries[0].values.length, 7);
  assert.equal(queries[1].sql, 'DELETE FROM bff_session.sessions WHERE id_hash=$1');
  assert.deepEqual(queries[1].values, [row.id_hash]);
});

test('login insert reports legacy sid constraint without logging PostgreSQL failed-row secrets', async () => {
  const raw = backend.credentials(userA), messages = [], info = console.info;
  repository.insert = async () => {
    throw Object.assign(new Error(raw.data.accessToken), { code: '23502', column: 'backend_session_id', detail: raw.token });
  };
  console.info = (...args) => messages.push(JSON.stringify(args));
  try {
    await assert.rejects(service.create(backend.response(raw)), { status: 503, reason: 'SessionSchemaUpgradeRequired' });
  } finally { console.info = info; }
  const output = messages.join('');
  assert.match(output, /SessionSchemaUpgradeRequired/);
  assert.ok(!output.includes(raw.data.accessToken) && !output.includes(raw.token));
});
