// Chromium -> production Next -> real Nest -> PostgreSQL + local HTTPS S3 transport.
// All databases end in _test. No production service or R2 bucket is used.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import https from 'node:https';
import { crc32, deflateSync } from 'node:zlib';
import pg from 'pg';
import { chromium } from 'playwright';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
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
let storage, browser, directory, manga, accountA, accountB, puts = 0, revokeAfterSecond = false, storageDelay = 1100;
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
  POSTGRES_PASSWORD: decodeURIComponent(new URL(adminUrl).password), JWT_ACCESS_PRIVATE_KEY_BASE64: Buffer.from(privateKey).toString('base64'), JWT_ACCESS_PUBLIC_KEY_BASE64: Buffer.from(publicKey).toString('base64'),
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
      if (puts === 4 && revokeAfterSecond) await storeDb.query("UPDATE bff_session.sessions SET refresh_state='invalid',access_token=NULL,refresh_token=NULL,failure_reason='TestSessionExpired' WHERE user_id=$1", [accountA.id]);
      await delay(storageDelay);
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
    await page.getByRole('row').filter({ hasText: manga.title }).getByRole('link', { name: 'Quản lý chương', exact: true }).click();
    await page.getByRole('button', { name: 'Nhập thư mục', exact: true }).click();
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

function cbz() {
  const image = png(), name = Buffer.from('1.png'), checksum = crc32(image);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4);
  local.writeUInt32LE(checksum, 14); local.writeUInt32LE(image.length, 18); local.writeUInt32LE(image.length, 22); local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
  central.writeUInt32LE(checksum, 16); central.writeUInt32LE(image.length, 20); central.writeUInt32LE(image.length, 24); central.writeUInt16LE(name.length, 28);
  const offset = local.length + name.length + image.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([local, name, image, central, name, end]);
}

async function httpUpload(page, suffix, fields, file = png(), field = 'images', filename = '1.png', ownerId = accountA.id) {
  return page.evaluate(async ({ path, fields, bytes, field, filename, ownerId }) => {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) body.set(key, value);
    body.set(field, new File([Uint8Array.from(atob(bytes), character => character.charCodeAt(0))], filename, { type: filename.endsWith('.cbz') ? 'application/zip' : 'image/png' }));
    const response = await fetch(path, { method: 'POST', body, headers: { 'X-Upload-Owner': ownerId } });
    return { status: response.status, body: await response.json() };
  }, { path: `/api/admin/uploads/mangas/${manga.id}/${suffix}`, fields, bytes: file.toString('base64'), field, filename, ownerId });
}

test('production multipart: cover, single chapter, CBZ, pages, ownership and backend validation', { timeout: 60000 }, async () => {
  storageDelay = 0;
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  await context.addInitScript(() => sessionStorage.setItem('nexus-manga:welcome:christmas-2026-12', 'dismissed'));
  const page = await context.newPage(); page.setDefaultTimeout(15000);
  const binaryRequests = [];
  page.on('request', request => { if (request.url().includes('/api/admin/uploads/')) binaryRequests.push(request); });
  try {
    await page.goto(origin + '/profile'); await signIn(page, accountA.email);
    await page.goto(origin + '/dashboard/manage');
    const row = page.getByRole('row').filter({ hasText: manga.title });
    await row.getByRole('link', { name: 'Quản lý chương', exact: true }).click();
    await page.getByRole('button', { name: 'Upload chương', exact: true }).click();
    const editor = page.getByRole('form', { name: 'Upload chương mới', exact: true });
    await editor.getByLabel('Số chương', { exact: true }).fill('10');
    await editor.locator('input[type=file]').setInputFiles({ name: '1.png', mimeType: 'image/png', buffer: png() });
    await editor.getByRole('button', { name: 'Upload và xuất bản chương', exact: true }).click();
    await editor.getByText('Chương đã được xuất bản.', { exact: false }).waitFor();
    const single = (await chapters()).find(chapter => Number(chapter.number) === 10); assert.ok(single);
    const cover = await httpUpload(page, 'cover', {}, png(), 'coverImage', 'cover.png');
    assert.equal(cover.status, 200); assert.ok(cover.body.data.coverImage.includes('/test-bucket/'));
    const imported = await httpUpload(page, 'chapters/import', { number: '11' }, cbz(), 'archive', 'Chapter 11.cbz');
    assert.equal(imported.status, 200); assert.equal(Number(imported.body.data.number), 11);
    const published = await httpUpload(page, `chapters/${single.id}/pages`, { startPage: '2' });
    assert.equal(published.status, 409); // Preserve Nest's draft-only page-upload contract.
    await apiDb.query("UPDATE tbl_chapters SET status='draft' WHERE id=$1", [single.id]);
    await editor.getByRole('button', { name: 'Về danh sách chương', exact: true }).click();
    await page.locator('li').filter({ has: page.getByText(/^Chương 10(?:\.00)?$/) }).getByRole('button', { name: 'Ảnh trang', exact: true }).click();
    await page.getByLabel('Ảnh trang', { exact: true }).setInputFiles({ name: '2.png', mimeType: 'image/png', buffer: png() });
    await page.locator('input[type=checkbox][required]').check();
    await page.getByRole('button', { name: 'Tải ảnh trang', exact: true }).click();
    await page.getByText('Đã cập nhật 1 trang ảnh', { exact: false }).waitFor();
    const pages = await httpUpload(page, `chapters/${single.id}/pages`, { startPage: '3' });
    assert.equal(pages.status, 200); assert.ok(Array.isArray(pages.body.data)); assert.equal(pages.body.data[0].pageNumber, 3);
    assert.equal((await apiDb.query('SELECT count(*) FROM tbl_chapter_pages WHERE chapter_id=$1', [single.id])).rows[0].count, '3');
    const before = puts;
    assert.equal((await httpUpload(page, 'chapters', { number: '12' }, png(), 'images', '1.png', accountB.id)).status, 401);
    const invalid = await httpUpload(page, 'chapters', { number: '12' }, Buffer.from('invalid image'));
    assert.equal(invalid.status, 400); assert.equal(invalid.body.uncertain, false);
    assert.equal(puts, before);
    const denied = await page.evaluate(async path => {
      const response = await fetch(path, { method: 'POST', body: new FormData(), headers: { 'X-Upload-Owner': 'wrong', 'Content-Type': 'text/plain' } });
      return response.status;
    }, `/api/admin/uploads/mangas/${manga.id}/cover`);
    assert.equal(denied, 401);
    for (const request of binaryRequests) {
      const headers = await request.allHeaders();
      assert.equal(headers['next-action'], undefined); assert.equal(headers.authorization, undefined);
    }
    // Live role lookup rejects demotion even if the session was created as ADMIN.
    await apiDb.query("UPDATE tbl_users SET role='USER' WHERE id=$1", [accountA.id]);
    const nonAdmin = await httpUpload(page, 'chapters', { number: '12' });
    assert.equal(nonAdmin.status, 403); assert.equal(nonAdmin.body.code, 'ADMIN_REQUIRED'); assert.equal(puts, before);
    await apiDb.query("UPDATE tbl_users SET role='ADMIN' WHERE id=$1", [accountA.id]);
  } finally {
    await apiDb.query("UPDATE tbl_users SET role='ADMIN' WHERE id=$1", [accountA.id]);
    await context.close();
  }
  const response = await fetch(`${origin}/api/admin/uploads/mangas/${manga.id}/cover`, {
    method: 'POST', body: new FormData(), headers: { Origin: origin, 'X-Upload-Owner': accountA.id },
  });
  assert.equal(response.status, 401);
  const crossSite = await fetch(`${origin}/api/admin/uploads/mangas/${manga.id}/cover`, { method: 'POST', body: new FormData(), headers: { Origin: 'https://attacker.example' } });
  assert.equal(crossSite.status, 403);
});

test('consecutive 8 MiB uploads do not retain a full file per request in production Next', { timeout: 90000 }, async () => {
  storageDelay = 0;
  const context = await browser.newContext();
  await context.addInitScript(() => sessionStorage.setItem('nexus-manga:welcome:christmas-2026-12', 'dismissed'));
  const page = await context.newPage();
  try {
    await page.goto(origin + '/profile'); await signIn(page, accountA.email);
    const file = Buffer.alloc(8 * 1024 * 1024); png().copy(file);
    const nextProcess = processes.at(-1);
    const rss = async () => Number((await readFile(`/proc/${nextProcess.pid}/status`, 'utf8')).match(/^VmRSS:\s+(\d+)/m)[1]) * 1024;
    const samples = [];
    for (let index = 0; index < 16; index++) {
      assert.equal((await httpUpload(page, 'chapters', { number: String(100 + index) }, file)).status, 200);
      samples.push(await rss());
    }
    const growth = Math.max(...samples.slice(8)) - Math.max(...samples.slice(0, 8));
    console.info('Production Next RSS samples (MiB):', samples.map(bytes => Math.round(bytes / 1024 / 1024)), 'late growth MiB:', Math.round(growth / 1024 / 1024));
    assert.ok(growth < 64 * 1024 * 1024, 'RSS must not grow by another full batch of 8 files');
    const saved = (await chapters()).filter(chapter => Number(chapter.number) >= 100);
    assert.equal(saved.length, 16);
  } finally { await context.close(); }
});

test('new-manga cover failure retains its record and replacement uses the multipart endpoint', { timeout: 45000 }, async () => {
  storageDelay = 0;
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  await context.addInitScript(() => sessionStorage.setItem('nexus-manga:welcome:christmas-2026-12', 'dismissed'));
  const page = await context.newPage(); page.setDefaultTimeout(15000);
  const slug = `cover-transport-${randomUUID()}`;
  try {
    await page.goto(origin + '/profile'); await signIn(page, accountA.email);
    await page.goto(origin + '/dashboard/manage');
    await page.getByRole('button', { name: 'Tạo truyện', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Tên truyện', { exact: true }).fill('Cover Transport Test');
    await dialog.getByLabel('Slug', { exact: true }).fill(slug);
    await dialog.getByLabel('Chọn ảnh bìa truyện mới', { exact: true }).setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: png() });
    // Simulated edge denial tests the client's Cloudflare classification and partial-create recovery.
    await page.route('**/api/admin/uploads/**/cover', route => route.fulfill({ status: 403, contentType: 'text/html', headers: { 'cf-ray': 'isolated-test-ray' }, body: '<html>Cloudflare blocked</html>' }));
    await dialog.getByRole('button', { name: 'Tạo truyện', exact: true }).click();
    await dialog.getByText('Truyện đã được tạo.', { exact: false }).waitFor();
    await dialog.getByText('Cloudflare', { exact: false }).waitFor();
    let created = (await apiDb.query('SELECT id,cover_image FROM tbl_mangas WHERE slug=$1', [slug])).rows;
    assert.equal(created.length, 1); assert.equal(created[0].cover_image, null);
    await page.unroute('**/api/admin/uploads/**/cover');
    await dialog.getByLabel('Chọn ảnh bìa', { exact: true }).setInputFiles({ name: 'retry.png', mimeType: 'image/png', buffer: png() });
    const requestPromise = page.waitForRequest(request => request.url().includes(`/api/admin/uploads/mangas/${created[0].id}/cover`));
    await dialog.getByRole('button', { name: 'Cập nhật ảnh bìa', exact: true }).click();
    const request = await requestPromise;
    assert.equal((await request.allHeaders())['next-action'], undefined);
    await dialog.getByText('Đã cập nhật ảnh bìa.', { exact: true }).waitFor();
    created = (await apiDb.query('SELECT id,cover_image FROM tbl_mangas WHERE slug=$1', [slug])).rows;
    assert.equal(created.length, 1); assert.ok(created[0].cover_image);
  } finally { await context.close(); await apiDb.query('DELETE FROM tbl_mangas WHERE slug=$1', [slug]); }
});
