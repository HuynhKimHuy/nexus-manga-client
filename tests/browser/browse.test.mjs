import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { before, after, test } from 'node:test';
import { chromium } from 'playwright';

// Production client against an isolated fixture implementing the unchanged API.
const port = 3136;
const origin = `http://127.0.0.1:${port}`;
const requests = [];
const genres = [{ name: 'Hành động', slug: 'action' }, { name: 'Phiêu lưu', slug: 'adventure' }];
const mangas = Array.from({ length: 72 }, (_, index) => ({
  id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
  slug: `story-${index + 1}`, title: `Truyện ${String(index + 1).padStart(2, '0')}`,
  author: index % 3 === 0 ? 'Nguyễn Cam' : 'Tác giả khác', coverImage: null,
  status: index % 3 === 0 ? 'completed' : 'ongoing', comicType: index % 2 === 0 ? 'manga' : 'manhwa',
  rating: '4.5', views: String(index + 1), releaseYear: 2026,
  updatedAt: new Date(Date.UTC(2026, 11, index + 1)).toISOString(),
  genres: index % 2 === 0 ? genres : genres.slice(0, 1),
}));
let fixture, app, browser, fail = false;
const logs = [];

before(async () => {
  fixture = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    requests.push(url);
    response.setHeader('Content-Type', 'application/json');
    if (url.pathname.endsWith('/comic-types')) {
      response.end(JSON.stringify({ data: [{ value: 'manga', label: 'Manga' }, { value: 'manhwa', label: 'Manhwa' }] }));
    } else if (url.pathname.endsWith('/genres')) {
      response.end(JSON.stringify({ data: genres }));
    } else if (url.pathname.endsWith('/mangas')) {
      if (fail) { response.writeHead(503); response.end('{}'); return; }
      const data = mangas.filter((manga) =>
        (!url.searchParams.get('comicType') || manga.comicType === url.searchParams.get('comicType')) &&
        (!url.searchParams.get('status') || manga.status === url.searchParams.get('status')) &&
        (!url.searchParams.get('genre') || manga.genres.some((genre) => genre.slug === url.searchParams.get('genre'))));
      const limit = Number(url.searchParams.get('limit') || 50);
      const page = Number(url.searchParams.get('page') || 1);
      const body = JSON.stringify({ data: data.slice((page - 1) * limit, page * limit), meta: { totalPages: Math.ceil(data.length / limit) } });
      setTimeout(() => response.end(body), url.searchParams.get('comicType') === 'manga' ? 180 : 0);
    } else { response.end(JSON.stringify({ data: [] })); }
  });
  await new Promise((resolve) => fixture.listen(0, '127.0.0.1', resolve));
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
    env: { ...process.env, NEXUS_API_URL: `http://127.0.0.1:${fixture.address().port}`, NEXUS_API_PREFIX: '/api/v1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  app.stdout.on('data', (data) => logs.push(String(data)));
  app.stderr.on('data', (data) => logs.push(String(data)));
  let ready = false;
  for (let count = 0; count < 100; count++) {
    try { if ((await fetch(origin + '/browse')).ok) { ready = true; break; } } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(ready, logs.join(''));
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
});

after(async () => {
  await browser?.close();
  if (app?.exitCode === null) { app.kill('SIGTERM'); await new Promise((resolve) => app.once('exit', resolve)); }
  await new Promise((resolve) => fixture?.close(resolve));
});

async function session(viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  await context.addInitScript(() => sessionStorage.setItem('nexus-manga:welcome:christmas-2026-12', 'dismissed'));
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(origin + '/browse');
  await ready(page, 72);
  return { context, page };
}

async function ready(page, count) {
  await page.waitForFunction((count) => {
    const results = document.querySelector('.browse-results');
    return results?.getAttribute('aria-busy') === 'false' && results.querySelector('.results-toolbar strong')?.textContent === String(count);
  }, count);
}

test('filters call the controller immediately, combine selections and sort all candidate pages', async () => {
  const { context, page } = await session();
  try {
    assert.equal(await page.getByRole('button', { name: 'Áp dụng bộ lọc' }).count(), 0);
    await page.getByLabel('Sắp xếp truyện').selectOption('views');
    assert.equal(await page.locator('.browse-grid h3').first().textContent(), 'Truyện 72');
    await page.getByRole('link', { name: '2', exact: true }).click();
    await page.waitForURL(/page=2/);
    const before = requests.length;
    await page.locator('aside').getByRole('radio', { name: /^Manga/ }).check();
    await ready(page, 36);
    assert.ok(!new URL(page.url()).searchParams.has('page'));
    assert.ok(requests.slice(before).some((url) => url.searchParams.get('comicType') === 'manga'));
    await page.locator('aside').getByRole('checkbox', { name: /^Đã hoàn thành/ }).check();
    await ready(page, 12);
    await page.locator('aside').getByRole('checkbox', { name: /^Đang tiến hành/ }).check();
    await ready(page, 36);
    await page.locator('aside').getByRole('checkbox', { name: 'Hành động', exact: true }).check();
    await page.locator('aside').getByRole('checkbox', { name: 'Phiêu lưu', exact: true }).check();
    await ready(page, 36);
    assert.ok(requests.some((url) => url.searchParams.get('genre') === 'action'));
    await page.reload();
    await ready(page, 36);
    assert.equal(await page.locator('aside input:checked').count(), 5);
    await page.locator('aside').getByRole('button', { name: 'Đặt lại' }).click();
    await ready(page, 72);
    assert.equal(new URL(page.url()).search, '');
  } finally { await context.close(); }
});

test('search debounces, retains input focus, matches authors and follows Back/Forward', async () => {
  const { context, page } = await session();
  try {
    const input = page.getByRole('textbox', { name: 'Tìm kiếm truyện hoặc tác giả' });
    await input.focus();
    const before = requests.length;
    await input.pressSequentially('Nguyễn Cam', { delay: 10 });
    assert.equal(new URL(page.url()).searchParams.get('q'), null);
    await ready(page, 24);
    assert.ok(requests.length > before);
    assert.equal(await input.evaluate((node) => node === document.activeElement), true);
    await input.fill('không tồn tại');
    await page.getByRole('heading', { name: 'Chưa tìm thấy câu chuyện phù hợp' }).waitFor();
    await page.goBack();
    await ready(page, 24);
    assert.equal(await input.inputValue(), 'Nguyễn Cam');
    await page.goForward();
    await page.getByRole('heading', { name: 'Chưa tìm thấy câu chuyện phù hợp' }).waitFor();
    await page.getByRole('button', { name: 'Xóa từ khóa' }).click();
    await ready(page, 72);
    await input.fill('Truyện 01');
    await input.press('Enter');
    await ready(page, 1);
  } finally { await context.close(); }
});

test('mobile dialog stays open through rapid selections and blue-gray theme works in light/dark', async () => {
  const { context, page } = await session({ width: 390, height: 844 });
  try {
    await page.getByRole('button', { name: 'Mở bộ lọc' }).click();
    const dialog = page.getByRole('dialog', { name: 'Bộ lọc truyện' });
    await dialog.getByRole('radio', { name: /^Manga/ }).check();
    await dialog.getByRole('radio', { name: /^Manhwa/ }).check();
    await ready(page, 36);
    assert.equal(await dialog.isVisible(), true);
    assert.equal(await dialog.getByRole('radio', { name: /^Manhwa/ }).isChecked(), true);
    await dialog.getByRole('checkbox', { name: 'Phiêu lưu', exact: true }).check();
    await page.getByRole('heading', { name: 'Chưa tìm thấy câu chuyện phù hợp' }).waitFor({ state: 'attached' });
    assert.equal(await dialog.getByRole('checkbox', { name: 'Hành động', exact: true }).isVisible(), true);
    await dialog.getByRole('button', { name: 'Đặt lại' }).click();
    await ready(page, 72);
    assert.equal(await dialog.isVisible(), true);
    await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
    for (const theme of ['light', 'dark']) {
      await page.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, theme);
      const color = await page.locator('.browse-search .primary').evaluate((node) => ({ background: getComputedStyle(node).backgroundColor, color: getComputedStyle(node).color }));
      assert.equal(color.background, 'rgb(83, 109, 134)');
      assert.equal(color.color, 'rgb(255, 255, 255)');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.screenshot({ path: `/tmp/nexus-browse-${theme}.png`, fullPage: true });
    }
  } finally { await context.close(); }
});

test('controller failure shows retry and recovers without losing the chosen filter', async () => {
  const { context, page } = await session();
  try {
    fail = true;
    await page.locator('aside').getByRole('radio', { name: /^Manga/ }).check();
    await page.getByRole('heading', { name: 'Chưa thể tải truyện' }).waitFor();
    fail = false;
    await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
    await ready(page, 36);
    assert.equal(await page.locator('aside').getByRole('radio', { name: /^Manga/ }).isChecked(), true);
  } finally { fail = false; await context.close(); }
});
