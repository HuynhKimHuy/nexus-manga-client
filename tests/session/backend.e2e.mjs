// Full BFF -> real Nest stateless RS256 JWT guards -> isolated PostgreSQL test database.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import pg from 'pg';
import { SessionService } from '../../src/lib/session/session.service.ts';
import { sessionPool, SessionRepository } from '../../src/lib/session/session.repository.ts';
import { authenticatedFetch } from '../../src/lib/session/authenticated-fetch.ts';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const apiRoot = process.env.NEXUS_TEST_API_ROOT ?? resolve('../nexus-manga-api');
const apiPort = 3197;
process.env.NEXUS_API_URL = `http://127.0.0.1:${apiPort}/api/v1`;
process.env.NEXUS_SESSION_DATABASE_URL ??= 'postgresql://nexus_bff_session:runtime-test-only@127.0.0.1:5559/bff_session_test';
process.env.NEXUS_SESSION_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64');
if (!new URL(process.env.NEXUS_SESSION_DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated test database required');
const db = new pg.Pool({ connectionString: 'postgresql://postgres:bff-test-only@127.0.0.1:5559/bff_api_test' });
const base = process.env.NEXUS_API_URL;
let child;
const users = [];
const post = (path, body = {}, cookie) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
async function account() {
  const email = `bff-contract-${randomUUID()}@example.test`;
  const registered = await post('/users', { email, password: 'password123' });
  assert.equal(registered.status, 201);
  const user = (await registered.json()).data; users.push(user.id);
  return { user, email };
}
async function login(email) { const response = await post('/auth/login', { email, password: 'password123' }); assert.equal(response.status, 200); return response; }
const requestId = () => randomUUID();
before(async () => {
  child = spawn(process.execPath, ['dist/main.js'], { cwd: apiRoot, stdio: 'ignore', env: { ...process.env,
    NODE_ENV: 'test', PORT: String(apiPort), POSTGRES_HOST: '127.0.0.1', POSTGRES_PORT: '5559',
    POSTGRES_DB: 'bff_api_test', POSTGRES_USER: 'postgres', POSTGRES_PASSWORD: 'bff-test-only',
    JWT_ACCESS_PRIVATE_KEY_BASE64: Buffer.from(privateKey).toString('base64'), JWT_ACCESS_PUBLIC_KEY_BASE64: Buffer.from(publicKey).toString('base64'), JWT_ACCESS_EXPIRES_IN: '2', JWT_REFRESH_EXPIRES_IN: '3600',
    R2_ACCOUNT_ID: 'test-account', R2_ACCESS_KEY_ID: 'test-key', R2_SECRET_ACCESS_KEY: 'test-secret', R2_BUCKET_NAME: 'test-bucket', R2_PUBLIC_URL: 'http://127.0.0.1:1' } });
  for (let count = 0; count < 100; count++) {
    try { if ((await fetch(base + '/health')).ok) return; } catch {}
    await delay(100);
  }
  throw new Error('Test Nest API did not start');
});
after(async () => {
  if (child && child.exitCode === null) { child.kill('SIGTERM'); await new Promise(resolve => child.once('exit', resolve)); }
  for (const id of users) await db.query('DELETE FROM tbl_users WHERE id=$1', [id]);
  await db.end(); await sessionPool().end();
});

test('stateless refresh accepts the same cookie concurrently and preserves token and expiry', async () => {
  const { email } = await account(); const response = await login(email);
  const cookie = response.headers.getSetCookie()[0];
  const results = await Promise.all([post('/auth/refresh', {}, cookie.split(';')[0]), post('/auth/refresh', {}, cookie.split(';')[0])]);
  assert.deepEqual(results.map(result => result.status), [200, 200]);
  for (const result of results) assert.equal(result.headers.getSetCookie()[0], cookie);
});

test('100 BFF requests with 2-second JWT TTL refresh once across four database pools', async () => {
  const { email, user } = await account(); const service = new SessionService();
  const session = await service.create(await login(email));
  const pools = Array.from({ length: 4 }, () => new pg.Pool({ connectionString: process.env.NEXUS_SESSION_DATABASE_URL, max: 3 }));
  try {
    await delay(2200);
    const services = pools.map(pool => new SessionService(new SessionRepository(pool)));
    const credentials = await Promise.all(Array.from({ length: 100 }, (_, index) => services[index % 4].valid(session.id, requestId())));
    assert.equal(new Set(credentials.map(value => value.token)).size, 1);
    assert.ok(credentials.every(value => value.version === 1 && value.row.user_id === user.id));
    const checked = await authenticatedFetch({ id: session.id, service }, `/users/${user.id}`);
    assert.equal(checked.status, 200);
    assert.equal(Object.hasOwn(credentials[0].row, 'backend_session_id'), false);
    assert.equal(credentials[0].row.expires_at.getTime(), session.expires.getTime());
  } finally { await Promise.all(pools.map(pool => pool.end())); }
});

test('repeated real JWT expirations remain authenticated, then logout is enforced', async () => {
  const { email, user } = await account(); const service = new SessionService();
  const session = await service.create(await login(email));
  for (let cycle = 0; cycle < 3; cycle++) {
    await delay(2100);
    const response = await authenticatedFetch({ id: session.id, service }, `/users/${user.id}`);
    assert.equal(response.status, 200);
  }
  await service.logout(session.id, requestId());
  await assert.rejects(service.valid(session.id, requestId()), { status: 401 });
});
