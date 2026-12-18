// Chromium -> production Next -> real Nest -> PostgreSQL + local HTTPS S3 transport.
// All databases end in _test. No production service or R2 bucket is used.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import https from 'node:https';
import { crc32, deflateSync } from 'node:zlib';
import pg from 'pg';
import { chromium } from 'playwright';

const run = promisify(execFile);
const origin = 'http://127.0.0.1:3128';
const api = 'http://127.0.0.1:3196/api/v1';
const adminUrl = process.env.NEXUS_SESSION_TEST_DATABASE_URL ?? 'postgresql://postgres:bff-test-only@127.0.0.1:5559/bff_session_test';
if (!new URL(adminUrl).pathname.endsWith('_test')) throw new Error('Dedicated test database required');
const testUrl = name => { const url = new URL(adminUrl); url.pathname = '/' + name; return url.href; };
const apiUrl = testUrl('bff_full_api_test'), storeUrl = testUrl('bff_full_session_test');
const runtimeUrl = new URL(storeUrl); runtimeUrl.username = 'nexus_bff_session'; runtimeUrl.password = 'runtime-test-only';
const owner = new pg.Pool({ connectionString: adminUrl });
const apiDb = new pg.Pool({ connectionString: apiUrl });
const storeDb = new pg.Pool({ connectionString: storeUrl });
const processes = [], logs = [], objects = new Map();
function png() {
  const chunk = (name, data) => {
    const type = Buffer.from(name), length = Buffer.alloc(4), checksum = Buffer.alloc(4);
    length.writeUInt32BE(data.length); checksum.writeUInt32BE(crc32(Buffer.concat([type, data])));
    return Buffer.concat([length, type, data, checksum]);
  };
  const header = Buffer.alloc(13); header.writeUInt32BE(32); header.writeUInt32BE(48, 4); header[8] = 8; header[9] = 6;
  const rows = Buffer.concat(Array.from({ length: 48 }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(32 * 4, 255)])));
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
let storage, browser, directory, manga, accountA, accountB, puts = 0, revokeAfterSecond = false;
const apiRoot = process.env.NEXUS_TEST_API_ROOT ?? resolve('../nexus-manga-api');
async function ready(url) {
  for (let index = 0; index < 150; index++) {
    try { if ((await fetch(url)).ok) return; } catch {}
    await delay(100);
  }
  throw new Error('Test server did not become ready');
}
function start(args, env, cwd) {
  const child = spawn(process.execPath, args, { env, cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  processes.push(child); child.stdout.on('data', value => logs.push(String(value))); child.stderr.on('data', value => logs.push(String(value)));
}
const baseEnv = () => ({ ...process.env, NODE_ENV: 'test', PORT: '3196', POSTGRES_HOST: new URL(adminUrl).hostname,
  POSTGRES_PORT: new URL(adminUrl).port || '5432', POSTGRES_DB: 'bff_full_api_test', POSTGRES_USER: decodeURIComponent(new URL(adminUrl).username),
  POSTGRES_PASSWORD: decodeURIComponent(new URL(adminUrl).password), JWT_ACCESS_SECRET: 'full-stack-test-only-key-at-least-32-characters',
  JWT_ACCESS_EXPIRES_IN: '2', JWT_REFRESH_EXPIRES_IN: '3600', R2_ACCESS_KEY_ID: 'full-stack-test-key', R2_SECRET_ACCESS_KEY: 'full-stack-test-secret', R2_BUCKET_NAME: 'test-bucket' });
async function register(label) {
  const email = `full-${label}-${randomUUID()}@example.test`;
  const response = await fetch(api + '/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'password123' }) });
  assert.equal(response.status, 201);
  const account = (await response.json()).data;
  await apiDb.query("UPDATE tbl_users SET role='ADMIN' WHERE id=$1", [account.id]);
  return account;
}
before(async () => {
  for (const name of ['bff_full_api_test', 'bff_full_session_test']) {
    if (!(await owner.query('SELECT 1 FROM pg_database WHERE datname=$1', [name])).rowCount) await owner.query(`CREATE DATABASE ${name}`);
  }
  await owner.query(`DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='nexus_bff_session') THEN
    CREATE ROLE nexus_bff_session LOGIN PASSWORD 'runtime-test-only' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; END IF; END $$`);
  await run(process.execPath, ['scripts/session-migrate.mjs', 'up'], { env: { ...process.env, NEXUS_SESSION_MIGRATION_URL: storeUrl } });
  directory = await mkdtemp(join(tmpdir(), 'nexus-full-e2e-'));
  const keyPath = join(directory, 'key.pem'), certPath = join(directory, 'cert.pem');
  await run('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyPath, '-out', certPath, '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1']);
  storage = https.createServer({ key: await readFile(keyPath), cert: await readFile(certPath) }, async (request, response) => {
    if (request.method === 'PUT') {
      const chunks = []; for await (const chunk of request) chunks.push(chunk);
      objects.set(request.url.split("?")[0], Buffer.concat(chunks)); puts++;
      // Revoke while chapter 2 is already authorized; its write completes, chapter 3 must stop.
      if (puts === 4 && revokeAfterSecond) await apiDb.query('UPDATE tbl_user_sessions SET revoked_at=clock_timestamp() WHERE user_id=$1', [accountA.id]);
      await delay(1100);
      response.writeHead(200, { ETag: '"test-etag"' }); return response.end();
    }
    if (request.method === 'DELETE') { objects.delete(request.url.split("?")[0]); response.writeHead(204); return response.end(); }
    const object = objects.get(request.url.split("?")[0]);
    response.writeHead(object ? 200 : 404, { 'Content-Type': 'image/png' }); response.end(object);
  });
  await new Promise(resolve => storage.listen(0, '127.0.0.1', resolve));
  const storageUrl = `https://127.0.0.1:${storage.address().port}`;
  const env = { ...baseEnv(), NODE_EXTRA_CA_CERTS: certPath, R2_ACCOUNT_ID: storageUrl, R2_PUBLIC_URL: storageUrl + '/test-bucket' };
  await run(process.execPath, ['node_modules/typeorm/cli.js', 'migration:run', '-d', 'dist/database/data-source.js'], { cwd: apiRoot, env });
  start(['dist/main.js'], env, apiRoot);
  await ready(api + '/health');
  accountA = await register('a'); accountB = await register('b');
  manga = (await apiDb.query('INSERT INTO tbl_mangas(title,slug) VALUES ($1,$2) RETURNING id,title', ['Full Stack Upload', `full-stack-${randomUUID()}`])).rows[0];
  start(['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3128'], {
    ...process.env, NODE_ENV: 'production', NEXUS_API_URL: api, NEXUS_SESSION_DATABASE_URL: runtimeUrl.href,
    NEXUS_SESSION_ORIGIN: origin, NEXUS_SESSION_ENCRYPTION_KEY: Buffer.alloc(32, 11).toString('base64') }, process.cwd());
  await ready(origin + '/api/session-health');
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
});
after(async () => {
  await browser?.close();
  for (const child of processes.reverse()) if (child.exitCode === null) { child.kill('SIGTERM'); await new Promise(resolve => child.once('exit', resolve)); }
  if (storage) { storage.closeAllConnections(); await new Promise(resolve => storage.close(resolve)); }
  if (manga) {
    await apiDb.query('DELETE FROM tbl_chapter_pages WHERE chapter_id IN (SELECT id FROM tbl_chapters WHERE manga_id=$1)', [manga.id]);
    await apiDb.query('DELETE FROM tbl_chapters WHERE manga_id=$1', [manga.id]);
    await apiDb.query('DELETE FROM tbl_mangas WHERE id=$1', [manga.id]);
  }
  for (const user of [accountA, accountB].filter(Boolean)) { await apiDb.query('DELETE FROM tbl_users WHERE id=$1', [user.id]); await storeDb.query('DELETE FROM bff_session.sessions WHERE user_id=$1', [user.id]); }
  await Promise.all([owner.end(), apiDb.end(), storeDb.end()]);
  if (directory) await rm(directory, { recursive: true, force: true });
});
async function signIn(page, email) {
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('password123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.getByRole('heading', { name: email, exact: true }).waitFor();
}
async function chapters() { return (await apiDb.query('SELECT id,number FROM tbl_chapters WHERE manga_id=$1 ORDER BY number', [manga.id])).rows; }

test('real full stack: token expiry, revoked session, account isolation, relogin and exact upload resume', { timeout: 60000 }, async () => {
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  await context.addInitScript(() => sessionStorage.setItem('nexus-manga:welcome:christmas-2026-12', 'dismissed'));
  const page = await context.newPage(); page.setDefaultTimeout(20000);
  try {
    const folder = join(directory, 'manga'); await mkdir(folder);
    for (let number = 1; number <= 5; number++) {
      const chapter = join(folder, `Chapter ${number}`); await mkdir(chapter);
      for (let index = 1; index <= 2; index++) await writeFile(join(chapter, `${index}.png`), png());
    }
    await page.goto(origin + '/profile'); await signIn(page, accountA.email);
    const cookies = (await context.cookies()).filter(cookie => cookie.name.startsWith('nexus-manga:'));
    assert.equal(cookies.length, 1); assert.equal(cookies[0].name, 'nexus-manga:session');
    await page.goto(origin + '/dashboard/manage');
    await page.getByRole('row').filter({ hasText: manga.title }).getByRole('button', { name: 'Quản lý chương', exact: true }).click();
    await page.getByRole('button', { name: 'Import thư mục', exact: true }).click();
    await page.getByLabel('Chọn thư mục truyện', { exact: true }).setInputFiles(folder);
    revokeAfterSecond = true;
    await page.getByRole('button', { name: 'Upload và xuất bản', exact: true }).click();
    const window = page.getByRole('region', { name: `Cập nhật ${manga.title}`, exact: true });
    await window.getByRole('link', { name: 'Đăng nhập lại', exact: true }).waitFor();
    const first = await chapters(); assert.equal(first.length, 2); assert.equal(puts, 4);
    await window.getByRole('link', { name: 'Đăng nhập lại', exact: true }).click();
    await signIn(page, accountB.email);
    assert.equal(await window.isVisible(), false); assert.equal((await chapters()).length, 2);
    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).last().click();
    await signIn(page, accountA.email);
    await window.getByRole('button', { name: 'Tải tiếp / thử lại chương lỗi', exact: true }).click();
    await window.getByText('Đã hoàn tất lượt tải.', { exact: false }).waitFor();
    const final = await chapters(); assert.equal(final.length, 5);
    assert.deepEqual(final.slice(0,2).map(row => row.id), first.map(row => row.id));
    const pages = (await apiDb.query('SELECT chapter_id,page_number FROM tbl_chapter_pages WHERE chapter_id=ANY($1::uuid[])', [final.map(row => row.id)])).rows;
    assert.equal(pages.length, 10); assert.equal(new Set(pages.map(row => `${row.chapter_id}:${row.page_number}`)).size, 10);
    assert.equal(puts, 10); assert.equal(objects.size, 10);
    const version = (await storeDb.query('SELECT max(credential_version) AS version FROM bff_session.sessions WHERE user_id=$1', [accountA.id])).rows[0].version;
    assert.ok(version >= 1);
    assert.ok(!logs.join('').includes('password123'));
    assert.ok(!logs.join('').includes(cookies[0].value));
    await window.getByRole('button', { name: 'Thu gọn', exact: true }).click();
    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).last().click();
    await page.getByLabel('Email', { exact: true }).waitFor();
    await page.goto(`${origin}/read/${manga.id}/${final[0].id}`);
    await page.locator('.mr-book-stage.is-ready').waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('.mr-book-host img')].some(image => image.naturalWidth === 32));
  } finally { await context.close(); }
});
