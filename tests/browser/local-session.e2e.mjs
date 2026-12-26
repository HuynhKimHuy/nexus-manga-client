// Opt-in, real local Next -> existing local Nest -> dedicated local BFF PostgreSQL.
// No TRUNCATE or backend cleanup. Only this run's newly created BFF session is aged/logged out.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import nextEnv from '@next/env';
import pg from 'pg';
import { chromium } from 'playwright';
import { apiBase } from '../../src/lib/api-base.mjs';
import { decryptToken } from '../../src/lib/session/token-encryption.ts';

nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const enabled = process.env.NEXUS_LOCAL_SESSION_E2E === '1';
const origin = process.env.NEXUS_LOCAL_SESSION_ORIGIN ?? 'http://localhost:3139';
const externalServer = process.env.NEXUS_LOCAL_SESSION_EXTERNAL === '1';
const loopback = host => ['localhost', '127.0.0.1', '[::1]'].includes(host);

test('local browser login, PostgreSQL refresh persistence and logout against real backend', { skip: !enabled, timeout: 90000 }, async () => {
  assert.ok(loopback(new URL(origin).hostname), 'The browser target must be local');
  const api = new URL(apiBase());
  const database = new URL(process.env.NEXUS_SESSION_DATABASE_URL);
  assert.ok(loopback(api.hostname) && loopback(database.hostname), 'This test only permits loopback services');
  assert.ok(!process.env.NEXUS_SITE_URL || loopback(new URL(process.env.NEXUS_SITE_URL).hostname), 'Do not run with production site configuration');
  const pool = new pg.Pool({ connectionString: database.href, connectionTimeoutMillis: 3000 });
  let app, browser, client, sessionHash, testUserId;
  const logs = [], responses = [];
  const password = randomUUID() + 'aA1!';
  const email = `bff-local-${randomUUID()}@example.test`;
  try {
    const { rows: [store] } = await pool.query(`SELECT current_database() AS name,
      to_regclass('public.tbl_users') IS NOT NULL OR to_regclass('public.users') IS NOT NULL AS application_database`);
    assert.ok(!store.application_database, 'Dedicated BFF database required');
    const registered = await fetch(api + '/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    assert.equal(registered.status, 201, 'Local backend registration must succeed');
    testUserId = (await registered.json()).data.id;
    // Disable network-dependent sitemap generation; the running backend is used by real auth requests.
    if (!externalServer) {
      app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3139'], {
        env: { ...process.env, NODE_ENV: 'production', NEXUS_SESSION_ORIGIN: origin, NEXUS_SITE_URL: origin }, stdio: ['ignore', 'pipe', 'pipe'],
      });
      app.stdout.on('data', value => logs.push(String(value)));
      app.stderr.on('data', value => logs.push(String(value)));
    }
    let ready = false;
    for (let index = 0; index < 100; index++) {
      try {
        const health = await fetch(origin + '/api/session-health', { signal: AbortSignal.timeout(1000) });
        if (health.ok) { ready = true; break; }
      } catch {}
      if (app && app.exitCode !== null) break;
      await delay(100);
    }
    assert.ok(ready, 'Built Next server and session schema must be ready');
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
    client = await browser.newContext();
    await client.addInitScript(() => sessionStorage.setItem('nexus-manga:welcome:christmas-2026-12', 'dismissed'));
    const page = await client.newPage();
    page.setDefaultTimeout(15000);
    page.on('response', async response => {
      if (response.request().method() === 'POST') responses.push(await response.text().catch(() => ''));
    });
    await page.goto(origin + '/profile');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await page.getByText('Đã đăng nhập', { exact: true }).waitFor();
    const cookies = (await client.cookies()).filter(cookie => cookie.name.startsWith('nexus-manga:'));
    assert.equal(cookies.length, 1);
    const cookie = cookies[0];
    assert.ok(cookie.name === 'nexus-manga:session' && /^[A-Za-z0-9_-]{43}$/.test(cookie.value), 'Only an opaque BFF cookie is allowed');
    assert.ok(cookie.httpOnly && cookie.secure && cookie.sameSite === 'Lax', 'Session cookie flags');
    sessionHash = createHash('sha256').update(cookie.value).digest('hex');
    const readRow = async () => (await pool.query('SELECT * FROM bff_session.sessions WHERE id_hash=$1 AND user_id=$2', [sessionHash, testUserId])).rows[0];
    const before = await readRow();
    assert.ok(before && before.backend_session_id === null, 'New session has no backend sid');
    const context = `${sessionHash}:${testUserId}:`;
    const refresh = decryptToken(before.refresh_token, context + 'refresh');
    const access = decryptToken(before.access_token, context + 'access');
    const accessClaims = JSON.parse(Buffer.from(access.split('.')[1], 'base64url'));
    assert.ok(accessClaims.sub === testUserId && accessClaims.tokenUse === 'access' && !Object.hasOwn(accessClaims, 'sid'), 'Real backend access JWT is stateless');
    assert.equal(JSON.parse(Buffer.from(access.split('.')[0], 'base64url')).alg, 'RS256');
    const refreshClaims = JSON.parse(Buffer.from(refresh.split('.')[1], 'base64url'));
    assert.equal(before.expires_at.getTime(), refreshClaims.exp * 1000);
    // Chromium adjusts cookie expiry for Date-header clock skew, up to a second here.
    // The persisted server deadline above must still equal the refresh JWT exp exactly.
    assert.ok(Math.abs(cookie.expires - refreshClaims.exp) <= 2, 'Browser cookie keeps the original refresh deadline');
    const stored = await page.evaluate(() => ({ cookie: document.cookie, local: { ...localStorage } }));
    assert.ok(!JSON.stringify(stored).includes(access) && !JSON.stringify(stored).includes(refresh), 'JWTs must not reach browser storage');
    assert.ok(!stored.cookie.includes('nexus-manga:session'), 'HttpOnly cookie is not readable by JavaScript');
    // Age only this new test session's preflight timestamp to exercise the real refresh endpoint now.
    await pool.query("UPDATE bff_session.sessions SET access_refresh_at=clock_timestamp()-interval '1 second' WHERE id_hash=$1 AND user_id=$2", [sessionHash, testUserId]);
    await page.reload();
    await page.getByText('Đã đăng nhập', { exact: true }).waitFor();
    const after = await readRow();
    assert.equal(after.credential_version, before.credential_version + 1);
    assert.equal(after.expires_at.getTime(), before.expires_at.getTime());
    assert.ok(decryptToken(after.refresh_token, context + 'refresh') === refresh, 'Backend keeps the same refresh JWT');
    const afterCookie = (await client.cookies()).find(item => item.name === cookie.name);
    assert.ok(afterCookie && afterCookie.value === cookie.value && afterCookie.expires === cookie.expires, 'Refresh preserves opaque cookie and expiry');
    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).last().click();
    await page.getByLabel('Email', { exact: true }).waitFor();
    assert.ok(!(await client.cookies()).some(item => item.name === cookie.name), 'Logout deletes browser cookie');
    assert.equal(await readRow(), undefined, 'Logout deletes the BFF row');
    const output = logs.join('') + responses.join('');
    assert.ok(!output.includes(access) && !output.includes(refresh) && !output.includes(password), 'Logs and action responses exclude credentials');
    assert.ok(!logs.join('').includes('SessionCreationFailed'), 'No session creation failure');
    console.info('Verified: real RS256 backend login -> encrypted PostgreSQL BFF session -> same-token refresh -> logout. Existing rows untouched.');
  } finally {
    // Only remove the new test session if an assertion interrupted the normal logout.
    if (sessionHash && testUserId) await pool.query('DELETE FROM bff_session.sessions WHERE id_hash=$1 AND user_id=$2', [sessionHash, testUserId]);
    await client?.close(); await browser?.close();
    if (app && app.exitCode === null) {
      app.kill('SIGTERM');
      await Promise.race([new Promise(resolve => app.once('exit', resolve)), delay(5000)]);
    }
    await pool.end();
  }
});
