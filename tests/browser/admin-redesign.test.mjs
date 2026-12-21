import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { before, after, test } from 'node:test';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import pg from 'pg';
import { adminFixture } from './admin-fixture.mjs';

const origin = 'http://127.0.0.1:3138';
const dbUrl = process.env.NEXUS_SESSION_TEST_DATABASE_URL || 'postgresql://postgres:bff-test-only@127.0.0.1:5559/bff_session_test';
if (!new URL(dbUrl).pathname.endsWith('_test')) throw new Error('Use a dedicated test database');
const db = new pg.Pool({ connectionString: dbUrl, connectionTimeoutMillis: 3000 });
let fixture, app, browser;
const logs = [];
const png = { name: '1.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64') };

before(async () => {
  await db.query(`DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='nexus_bff_session') THEN CREATE ROLE nexus_bff_session LOGIN PASSWORD 'runtime-test-only' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; END IF; END $$`);
  await promisify(execFile)(process.execPath, ['scripts/session-migrate.mjs', 'up'], { env: { ...process.env, NEXUS_SESSION_MIGRATION_URL: dbUrl } });
  fixture = await adminFixture();
  const runtime = new URL(dbUrl); runtime.username = 'nexus_bff_session'; runtime.password = 'runtime-test-only';
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3138'], {
    env: { ...process.env, NEXUS_API_URL: fixture.url, NEXUS_API_PREFIX: '/api/v1', NEXUS_SESSION_ORIGIN: origin, NEXUS_SESSION_DATABASE_URL: runtime.href, NEXUS_SESSION_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64') }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  app.stdout.on('data', (data) => logs.push(String(data))); app.stderr.on('data', (data) => logs.push(String(data)));
  let started = false;
  for (let count = 0; count < 100; count++) {
    try { if ((await fetch(origin + '/browse')).ok) { started = true; break; } } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(started, logs.join(''));
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
}, { timeout: 30000 });

after(async () => {
  await browser?.close();
  if (app?.exitCode === null) { app.kill('SIGTERM'); await new Promise((resolve) => app.once('exit', resolve)); }
  await fixture?.close(); await db.end();
  await writeFile('/tmp/nexus-admin-redesign-server.log', logs.join(''));
});
async function session(viewport = { width: 1536, height: 1024 }) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  await context.addInitScript(() => sessionStorage.setItem('nexus-manga:welcome:christmas-2026-12', 'dismissed'));
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(origin + '/profile');
  await page.getByLabel('Email', { exact: true }).fill(fixture.user.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('password123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.getByText('Đã đăng nhập', { exact: true }).waitFor();
  await page.goto(origin + '/dashboard/manage');
  await page.getByRole('table', { name: 'Quản lý truyện', exact: true }).waitFor();
  return { context, page, errors };
}
async function openFirst(page) {
  await page.getByRole('link', { name: 'Quản lý chương', exact: true }).first().click();
  await page.getByRole('heading', { name: 'Danh sách chương', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Xem ảnh trang 1', exact: true }).waitFor();
}

test('admin list filters automatically, paginates and restores URL state after detail navigation', async () => {
  const { context, page, errors } = await session();
  try {
    assert.equal(await page.locator('tbody tr').count(), 12);
    await page.getByRole('button', { name: 'Trang sau', exact: true }).click();
    await page.waitForURL(/page=2/);
    assert.ok((await page.locator('tbody tr').first().textContent()).includes('Ánh trăng 13'));
    await openFirst(page);
    await page.getByRole('link', { name: 'Danh sách truyện', exact: true }).click();
    await page.waitForURL(/page=2/);
    await page.getByRole('table', { name: 'Quản lý truyện' }).waitFor();
    assert.ok((await page.locator('tbody tr').first().textContent()).includes('Ánh trăng 13'));
    await page.getByRole('textbox', { name: 'Tìm nội dung quản lý' }).fill('Thanh Lam');
    await page.getByRole('status').filter({ hasText: 'trong 18 truyện' }).waitFor();
    assert.ok(!new URL(page.url()).searchParams.has('page'));
    await page.getByRole('button', { name: 'Đặt lại', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'trong 36 truyện' }).waitFor();
    await page.getByText('Trạng thái', { exact: true }).first().click();
    await page.getByRole('checkbox', { name: 'Đã hoàn thành', exact: true }).check();
    await page.getByRole('status').filter({ hasText: 'trong 12 truyện' }).waitFor();
    assert.ok(fixture.requests.some((request) => request.query?.status === 'completed'));
    await page.getByRole('checkbox', { name: 'Đang tiến hành', exact: true }).check();
    await page.getByRole('status').filter({ hasText: 'trong 36 truyện' }).waitFor();
    await page.getByRole('button', { name: 'Đặt lại', exact: true }).click();
    await page.getByRole('combobox', { name: 'Số dòng mỗi trang' }).selectOption('24');
    // Next retains previous routes in hidden Activity trees. Count only the
    // visible catalog, rather than hidden chapter tables from a previous route.
    await page.getByRole('table', { name: 'Quản lý truyện', exact: true }).locator('tbody tr').nth(23).waitFor();
    assert.equal(await page.getByRole('table', { name: 'Quản lý truyện', exact: true }).locator('tbody tr').count(), 24);
    await page.reload();
    await page.getByRole('table', { name: 'Quản lý truyện' }).waitFor();
    assert.equal(await page.locator('tbody tr').count(), 24);
    assert.deepEqual(errors, []);
    await page.screenshot({ path: '/tmp/nexus-admin-list-desktop.png', fullPage: true });
  } finally { await context.close(); }
});

test('detail selects the highest decimal chapter, reads only selected pages, and handles invalid chapter IDs', async () => {
  const { context, page, errors } = await session();
  try {
    const before = fixture.requests.length;
    await openFirst(page);
    const selected = new URL(page.url()).searchParams.get('chapter');
    assert.equal(selected, fixture.chapters.get(fixture.mangas[0].id).at(-1).id);
    const reads = fixture.requests.slice(before).filter((request) => request.path.endsWith('/pages'));
    assert.ok(reads.length > 0 && reads.every((request) => request.path.includes(selected)));
    await page.getByRole('button', { name: 'Xem ảnh trang 1', exact: true }).click();
    await page.getByRole('dialog', { name: 'Trang 1 · Chương 2.5' }).waitFor();
    await page.getByRole('button', { name: 'Đóng', exact: true }).click();
    await page.screenshot({ path: '/tmp/nexus-admin-detail-desktop.png', fullPage: true });
    const other = fixture.chapters.get(fixture.mangas[1].id)[0].id;
    const path = `/dashboard/manage/${fixture.mangas[0].id}?chapter=${other}`;
    const readCount = fixture.requests.filter((request) => request.path.includes(other)).length;
    await page.goto(origin + path);
    await page.getByRole('heading', { name: 'Chương không thuộc truyện hoặc đã bị xóa' }).waitFor();
    assert.equal(fixture.requests.filter((request) => request.path.includes(other)).length, readCount);
    await page.getByRole('button', { name: 'Chọn lại chương' }).click();
    await page.getByRole('button', { name: 'Xem ảnh trang 3' }).waitFor();
    await page.reload();
    await page.getByRole('button', { name: 'Xem ảnh trang 3' }).waitFor();
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('selected page files and a running upload survive navigation without duplicate writes', async () => {
  const { context, page, errors } = await session();
  try {
    await openFirst(page);
    const form = page.getByRole('form', { name: 'Tải thêm ảnh trang' });
    await form.getByLabel('Chọn ảnh trang', { exact: true }).setInputFiles(png);
    await form.getByRole('checkbox').check();
    await page.getByRole('link', { name: 'Danh sách truyện', exact: true }).click();
    await page.getByRole('table', { name: 'Quản lý truyện' }).waitFor();
    await openFirst(page);
    await page.getByText('1 ảnh đã chọn', { exact: true }).waitFor();
    assert.equal(await form.getByRole('checkbox').isChecked(), true);
    const before = fixture.uploads.length;
    fixture.delay = 1500;
    await form.getByRole('button', { name: 'Tải thêm ảnh', exact: true }).click();
    await page.getByRole('link', { name: 'Danh sách truyện', exact: true }).click();
    await page.getByRole('table', { name: 'Quản lý truyện' }).waitFor();
    await page.getByText('Đã tải 1 trang ảnh.', { exact: true }).last().waitFor();
    assert.equal(fixture.uploads.length, before + 1);
    await openFirst(page);
    await page.getByRole('button', { name: 'Xem ảnh trang 4' }).waitFor();
    await form.getByLabel('Chọn ảnh trang', { exact: true }).setInputFiles(png);
    await form.getByText('1 ảnh đã chọn', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
  } finally { fixture.delay = 0; await context.close(); }
});

test('persistent new-chapter form keeps selected files and publishes after route changes', async () => {
  const { context, page } = await session();
  try {
    await openFirst(page);
    await page.getByRole('button', { name: 'Upload chương', exact: true }).click();
    const form = page.getByRole('form', { name: 'Upload chương mới' });
    await form.getByLabel('Số chương', { exact: true }).fill('3');
    await form.getByLabel('Tiêu đề', { exact: true }).fill('Chương mới');
    await form.getByLabel('Ảnh trang truyện', { exact: true }).setInputFiles(png);
    const window = page.getByRole('region', { name: 'Cập nhật Ánh trăng 01', exact: true });
    await window.getByRole('button', { name: 'Thu gọn', exact: true }).click();
    await page.getByRole('link', { name: 'Danh sách truyện', exact: true }).click();
    await page.getByRole('table', { name: 'Quản lý truyện' }).waitFor();
    await openFirst(page);
    await page.getByRole('button', { name: 'Upload chương', exact: true }).click();
    assert.equal(await form.getByLabel('Số chương', { exact: true }).inputValue(), '3');
    assert.equal(await form.getByLabel('Ảnh trang truyện', { exact: true }).evaluate((input) => input.files.length), 1);
    await form.getByRole('button', { name: 'Upload và xuất bản chương' }).click();
    await window.getByText('Chương đã được xuất bản.', { exact: false }).waitFor();
    assert.ok(fixture.uploads.some((upload) => upload.number === '3'));
    await window.getByRole('button', { name: 'Thu gọn', exact: true }).click();
    await page.getByRole('button', { name: /Chương 3/ }).first().waitFor();
  } finally { await context.close(); }
});

test('mobile detail, dark theme, genre navigation and legacy cover links remain usable', async () => {
  const { context, page, errors } = await session({ width: 390, height: 844 });
  try {
    await openFirst(page);
    await page.getByRole('button', { name: 'Sửa thông tin', exact: true }).click();
    const editor = page.getByRole('dialog', { name: 'Sửa truyện: Ánh trăng 01', exact: true });
    await editor.getByLabel('Tên truyện', { exact: true }).waitFor();
    assert.equal(await editor.getByLabel('Họa sĩ', { exact: true }).inputValue(), 'Hải Nam');
    await editor.getByRole('button', { name: 'Đóng', exact: true }).click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: '/tmp/nexus-admin-detail-mobile.png', fullPage: true });
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await page.screenshot({ path: '/tmp/nexus-admin-detail-dark.png', fullPage: true });
    await page.getByRole('button', { name: 'Mở thanh quản lý' }).click();
    const drawer = page.getByRole('dialog', { name: 'Truyện Mất Ngủ' });
    await drawer.getByRole('link', { name: 'Thể loại', exact: true }).click();
    await page.getByRole('heading', { name: 'Quản lý thể loại', exact: true }).waitFor();
    await page.getByRole('table', { name: 'Quản lý thể loại', exact: true }).waitFor();
    await page.goto(origin + `/dashboard/manage?manga=${fixture.mangas[0].id}&action=cover`);
    await page.getByRole('dialog', { name: 'Đổi ảnh bìa: Ánh trăng 01' }).waitFor();
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('an uncertain page upload is reconciled by reading pages without sending files twice', async () => {
  const { context, page } = await session();
  try {
    const manga = fixture.mangas[1];
    await page.goto(origin + `/dashboard/manage/${manga.id}`);
    await page.getByRole('button', { name: 'Xem ảnh trang 3' }).waitFor();
    const form = page.getByRole('form', { name: 'Tải thêm ảnh trang' });
    await form.getByLabel('Chọn ảnh trang', { exact: true }).setInputFiles(png);
    await form.getByRole('checkbox').check();
    const before = fixture.uploads.length;
    fixture.disconnect = true;
    await form.getByRole('button', { name: 'Tải thêm ảnh', exact: true }).click();
    const verify = page.getByRole('button', { name: 'Kiểm tra kết quả', exact: true });
    await verify.waitFor();
    assert.equal(fixture.uploads.length, before + 1);
    assert.equal(await form.getByRole('button', { name: 'Tải thêm ảnh', exact: true }).isDisabled(), true);
    fixture.disconnect = false;
    await verify.click();
    await page.getByText('Các số trang đã tồn tại trên máy chủ. Kiểm tra ảnh đã tải; không gửi lại.', { exact: true }).last().waitFor();
    await page.getByRole('button', { name: 'Xem ảnh trang 4' }).waitFor();
    assert.equal(fixture.uploads.length, before + 1);
  } finally { fixture.disconnect = false; await context.close(); }
});

test('chapter status, metadata editing and confirmed deletion work through unchanged API endpoints', async () => {
  const { context, page, errors } = await session();
  try {
    await openFirst(page);
    await page.getByRole('button', { name: /Chương 2\.5/ }).first().click();
    const panel = page.getByRole('region', { name: 'Ảnh trang chương 2.5', exact: true });
    const before = fixture.requests.filter((request) => request.method === 'PATCH').length;
    fixture.disconnect = true;
    await panel.getByRole('button', { name: 'Xuất bản chương', exact: true }).click();
    await panel.getByRole('button', { name: 'Tải lại trạng thái chương', exact: true }).waitFor();
    fixture.disconnect = false;
    await panel.getByRole('button', { name: 'Tải lại trạng thái chương', exact: true }).click();
    await panel.getByRole('button', { name: 'Chuyển sang nháp', exact: true }).waitFor();
    assert.equal(fixture.requests.filter((request) => request.method === 'PATCH').length, before + 1);
    assert.equal(await panel.getByLabel('Chọn ảnh trang', { exact: true }).isDisabled(), true);
    await panel.getByRole('button', { name: 'Chuyển sang nháp', exact: true }).click();
    await panel.getByRole('button', { name: 'Xuất bản chương', exact: true }).waitFor();
    const chapterId = new URL(page.url()).searchParams.get('chapter');
    await page.locator('summary[aria-label="Thao tác chương 2.5"]').click();
    await page.getByRole('button', { name: 'Xóa chương', exact: true }).click();
    const confirm = page.getByRole('dialog', { name: 'Xóa chương 2.5', exact: true });
    await confirm.getByRole('button', { name: 'Xóa chương', exact: true }).click();
    await confirm.waitFor({ state: 'hidden' });
    await page.waitForFunction((id) => new URL(location.href).searchParams.get('chapter') !== id, chapterId);
    assert.ok(!fixture.chapters.get(fixture.mangas[0].id).some((chapter) => chapter.id === chapterId));
    await page.getByRole('button', { name: 'Sửa thông tin', exact: true }).click();
    const editor = page.getByRole('dialog', { name: 'Sửa truyện: Ánh trăng 01', exact: true });
    await editor.getByLabel('Tên truyện', { exact: true }).fill('Ánh trăng đã cập nhật');
    await editor.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await page.getByRole('heading', { name: 'Ánh trăng đã cập nhật', exact: true }).waitFor();
    assert.equal(fixture.mangas[0].title, 'Ánh trăng đã cập nhật');
    assert.deepEqual(errors, []);
  } finally { fixture.disconnect = false; await context.close(); }
});
