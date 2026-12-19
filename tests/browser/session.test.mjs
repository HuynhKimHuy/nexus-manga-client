import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import pg from 'pg';
import { backendFixture, userA, userB } from '../session/fixture.mjs';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const origin = 'http://127.0.0.1:3123';
const testUrl = process.env.NEXUS_SESSION_TEST_DATABASE_URL ?? 'postgresql://postgres:bff-test-only@127.0.0.1:5559/bff_session_test';
if (!new URL(testUrl).pathname.endsWith('_test')) throw new Error('Dedicated test database required');
const db = new pg.Pool({ connectionString: testUrl });
const runtime = new URL(testUrl); runtime.username = 'nexus_bff_session'; runtime.password = 'runtime-test-only';
let fixture, app, browser;
const serverLogs = [];
before(async () => {
  fixture = await backendFixture({ ttl: 2 });
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3123'], {
    env: { ...process.env, NEXUS_API_URL: fixture.url, NEXUS_API_PREFIX: '/api/v1', NEXUS_SESSION_ORIGIN: origin,
      NEXUS_SESSION_DATABASE_URL: runtime.href, NEXUS_SESSION_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64') }, stdio: ['ignore', 'pipe', 'pipe'] });
  app.stdout.on('data', value => serverLogs.push(String(value)));
  app.stderr.on('data', value => serverLogs.push(String(value)));
  for (let count = 0; count < 100; count++) {
    try { if ((await fetch(origin + '/api/session-health')).ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
});
after(async () => {
  await browser?.close(); if (app?.exitCode === null) { app.kill('SIGTERM'); await new Promise(resolve => app.once('exit', resolve)); }
  await fixture?.close(); await db.end();
});
async function login(page) {
  await page.goto(origin + '/profile');
  await page.getByLabel('Email', { exact: true }).fill(userA.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('password123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.getByText('Đã đăng nhập', { exact: true }).waitFor();
}

test('browser receives one opaque Secure HttpOnly cookie; two tabs survive JWT expirations then logout', async () => {
  const context = await browser.newContext();
  await context.addInitScript(() => sessionStorage.setItem('nexus-manga:welcome:christmas-2026-12', 'dismissed'));
  const page = await context.newPage(); const replies = [];
  page.on('response', async response => {
    if (response.request().method() === 'POST') replies.push(await response.text().catch(() => ''));
  });
  try {
    await login(page);
    const cookies = (await context.cookies()).filter(cookie => cookie.name.startsWith('nexus-manga:'));
    assert.equal(cookies.length, 1); assert.equal(cookies[0].name, 'nexus-manga:session');
    assert.match(cookies[0].value, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(cookies[0].httpOnly, true); assert.equal(cookies[0].secure, true); assert.equal(cookies[0].sameSite, 'Lax');
    assert.ok(!(await page.evaluate(() => document.cookie)).includes('nexus-manga:session'));
    const tab = await context.newPage();
    for (let cycle = 0; cycle < 2; cycle++) {
      await page.waitForTimeout(2200);
      await Promise.all([page.reload(), tab.goto(origin + '/profile')]);
      await Promise.all([page.getByText('Đã đăng nhập', { exact: true }).waitFor(), tab.getByText('Đã đăng nhập', { exact: true }).waitFor()]);
    }
    assert.equal(fixture.refreshCalls, 2);
    const hash = createHash('sha256').update(cookies[0].value).digest('hex');
    const stored = (await db.query('SELECT credential_version FROM bff_session.sessions WHERE id_hash=$1', [hash])).rows[0];
    assert.equal(stored.credential_version, 2);
    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).last().click();
    await page.getByLabel('Email', { exact: true }).waitFor();
    assert.ok(!(await context.cookies()).some(cookie => cookie.name === 'nexus-manga:session'));
    assert.equal((await db.query('SELECT refresh_state FROM bff_session.sessions WHERE id_hash=$1', [hash])).rows[0].refresh_state, 'revoked');
    assert.ok(replies.every(body => !body.includes('accessToken') && !body.includes('refreshToken')));
    const combinedLogs = serverLogs.join('');
    for (const token of fixture.tokens.keys()) assert.ok(!combinedLogs.includes(token));
    assert.ok(!combinedLogs.includes(cookies[0].value));
    assert.ok(!combinedLogs.includes('password123'));
  } finally { await context.close(); }
});


test('upload window preserves selected files and completed chapters across reauthentication', async () => {
  fixture.writes.clear(); fixture.uploadDelay = 1200;
  const context = await browser.newContext();
  await context.addInitScript(() => sessionStorage.setItem('nexus-manga:welcome:christmas-2026-12', 'dismissed'));
  const page = await context.newPage(); page.setDefaultTimeout(15000);
  const directory = await mkdtemp(join(tmpdir(), 'nexus-bff-upload-'));
  try {
    for (let number = 1; number <= 5; number++) {
      const chapter = join(directory, `Chapter ${number}`); await mkdir(chapter);
      await writeFile(join(chapter, '1.png'), Buffer.from('89504e470d0a1a0a00000000', 'hex'));
    }
    await login(page);
    await page.goto(origin + '/dashboard/manage');
    await page.getByRole('button', { name: 'Quản lý chương', exact: true }).click();
    await page.getByRole('button', { name: 'Import thư mục', exact: true }).click();
    await page.getByLabel('Chọn thư mục truyện', { exact: true }).setInputFiles(directory);
    fixture.afterWrite = chapter => { if (chapter.number === '2') for (const session of fixture.sessions.values()) session.revoked = true; };
    await page.getByRole('button', { name: 'Upload và xuất bản', exact: true }).click();
    const window = page.getByRole('region', { name: 'Cập nhật Session Upload Test', exact: true });
    await window.getByText('Phiên đăng nhập đã hết hạn.', { exact: false }).last().waitFor();
    assert.equal(fixture.writes.size, 2);
    // Client navigation keeps the upload workspace and its File objects mounted.
    await window.getByRole('link', { name: 'Đăng nhập lại', exact: true }).click();
    await page.getByLabel('Email', { exact: true }).fill(userA.email);
    await page.getByLabel('Mật khẩu', { exact: true }).fill('password123');
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await page.getByText('Đã đăng nhập', { exact: true }).waitFor();
    fixture.afterWrite = () => {};
    await window.getByRole('button', { name: 'Tải tiếp / thử lại chương lỗi', exact: true }).click();
    await window.getByText('Đã hoàn tất lượt tải.', { exact: false }).waitFor();
    assert.equal(fixture.writes.size, 5);
    assert.ok([...fixture.writes.values()].every(chapter => chapter.pageCount === 1));
    assert.equal(await window.locator('li[data-state="success"]').count(), 5);
  } finally { fixture.afterWrite = () => {}; fixture.uploadDelay = 0; await context.close(); await rm(directory, { recursive: true, force: true }); }
});


test('account changes and logout propagate to an already-open tab without sharing credentials', async () => {
  const context = await browser.newContext();
  await context.addInitScript(() => sessionStorage.setItem('nexus-manga:welcome:christmas-2026-12', 'dismissed'));
  const first = await context.newPage(); const other = await context.newPage();
  try {
    await first.goto(origin + '/profile'); await other.goto(origin + '/profile');
    await first.getByLabel('Email', { exact: true }).fill(userA.email);
    await first.getByLabel('Mật khẩu', { exact: true }).fill('password123');
    await first.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await other.getByText('Đã đăng nhập', { exact: true }).waitFor();
    await other.getByRole('button', { name: 'Đăng xuất', exact: true }).last().click();
    await first.getByLabel('Email', { exact: true }).waitFor();
    await other.getByLabel('Email', { exact: true }).fill(userB.email);
    await other.getByLabel('Mật khẩu', { exact: true }).fill('password123');
    await other.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await first.getByRole('heading', { name: userB.email, exact: true }).waitFor();
    const signal = await first.evaluate(() => localStorage.getItem('nexus-manga:auth-change'));
    assert.match(signal, /^[0-9a-f-]{36}$/);
    assert.ok(!signal.includes(userA.id) && !signal.includes(userB.email));
  } finally { await context.close(); }
});

test('interrupted upload responses are reconciled and browser network failures stop without replay', async () => {
  fixture.writes.clear(); fixture.mode = 'upload-disconnect';
  const context = await browser.newContext();
  await context.addInitScript(() => sessionStorage.setItem('nexus-manga:welcome:christmas-2026-12', 'dismissed'));
  const page = await context.newPage(); page.setDefaultTimeout(15000);
  const directory = await mkdtemp(join(tmpdir(), 'nexus-interrupted-upload-'));
  let attempts = 0;
  page.on('request', request => { if (request.url().includes('/api/admin/uploads/')) attempts++; });
  try {
    const chapter = join(directory, 'Chapter 21'); await mkdir(chapter); await writeFile(join(chapter, '1.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
    await login(page); await page.goto(origin + '/dashboard/manage');
    await page.getByRole('button', { name: 'Quản lý chương', exact: true }).click();
    await page.getByRole('button', { name: 'Import thư mục', exact: true }).click();
    await page.getByLabel('Chọn thư mục truyện', { exact: true }).setInputFiles(directory);
    await page.getByRole('button', { name: 'Upload và xuất bản', exact: true }).click();
    await page.locator('li[data-state="exists"]').waitFor();
    assert.equal(fixture.writes.size, 1); assert.equal(attempts, 1);
    fixture.mode = 'ok';
    const next = join(directory, 'Chapter 22'); await mkdir(next); await writeFile(join(next, '1.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
    await page.getByLabel('Chọn thư mục truyện', { exact: true }).setInputFiles(directory);
    await page.route('**/api/admin/uploads/**', route => route.abort('connectionreset'));
    await page.getByRole('button', { name: 'Upload và xuất bản', exact: true }).click();
    await page.locator('li[data-state="uncertain"]').waitFor();
    const before = attempts;
    await page.getByRole('button', { name: 'Kiểm tra kết quả trên máy chủ', exact: true }).click();
    await page.getByText('Đã kiểm tra kết quả trên máy chủ.', { exact: false }).waitFor();
    assert.equal(attempts, before); assert.equal(fixture.writes.size, 1);
  } finally { fixture.mode = 'ok'; await context.close(); await rm(directory, { recursive: true, force: true }); }
});
