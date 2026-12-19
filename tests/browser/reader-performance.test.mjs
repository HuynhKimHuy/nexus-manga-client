import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { before, after, test } from 'node:test';
import { chromium } from 'playwright';

// Isolated production server and generated images; never uses a real account or API.
const appPort = Number(process.env.NEXUS_BROWSER_PORT || 3113);
const fixturePort = Number(process.env.NEXUS_FIXTURE_PORT || 3114);
const origin = `http://127.0.0.1:${appPort}`;
const mangaId = '00000000-0000-4000-8000-000000000001';
const chapterId = '00000000-0000-4000-8000-000000001001';
const readerPath = `/read/${mangaId}/${chapterId}`;
const personalKey = 'nexus-manga:personal:v1';
const processes = [];
let browser;

async function ready(url) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try { if ((await fetch(url)).ok) return; } catch { /* Wait for startup. */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Server did not start: ${url}`);
}

before(async () => {
  const env = { ...process.env, NEXUS_FIXTURE_PORT: String(fixturePort),
    NEXUS_API_URL: `http://127.0.0.1:${fixturePort}`, NEXUS_API_PREFIX: '/api/v1' };
  for (const args of [ ['tests/browser/fixture.mjs'],
    ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(appPort)] ]) {
    const child = spawn(process.execPath, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    processes.push(child);
    child.stderr.on('data', () => {});
    child.stdout.on('data', () => {});
  }
  await ready(`http://127.0.0.1:${fixturePort}/api/v1/mangas`);
  await ready(origin);
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
});

after(async () => {
  await browser?.close();
  for (const child of processes) child.kill('SIGTERM');
});

async function session(options = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 },
    isMobile: true, hasTouch: true, ...options });
  await context.addInitScript(() => sessionStorage.setItem('nexus-manga:welcome:christmas-2026-12', 'dismissed'));
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return { context, page, errors };
}

async function pageNumber(page, value) {
  await page.waitForFunction((value) => document.querySelector('.mr-page-picker select')?.value === String(value), value);
}

async function controls(page) {
  await page.keyboard.press('Tab');
}

async function settings(page, label, value) {
  await controls(page);
  await page.getByRole('button', { name: 'Cài đặt đọc', exact: true }).click();
  await page.getByLabel(label).selectOption(value);
  await page.getByRole('button', { name: 'Đóng cài đặt', exact: true }).click();
}

test('mobile keeps animated touch flips, bounded images, jump and resume across modes', async () => {
  const { context, page, errors } = await session();
  try {
    await page.goto(origin + readerPath);
    await page.locator('.mr-book-stage.is-ready').waitFor();
    await pageNumber(page, 1);
    assert.equal(await page.locator('.mr-sheet').count(), 301);
    assert.ok(await page.locator('.mr-book-host img').count() <= 6);
    assert.equal(await page.locator('.mr-sheet-content:not([inert])').count(), 1);

    // Tap the forward edge, then perform a real touch swipe in RTL direction.
    let box = await page.locator('.mr-sheet-content:not([inert]) .mr-image').boundingBox();
    await page.touchscreen.tap(box.x + box.width * 0.08, box.y + box.height * 0.5);
    await pageNumber(page, 2);
    await page.waitForTimeout(700);
    box = await page.locator('.mr-sheet-content:not([inert]) .mr-image').boundingBox();
    const cdp = await context.newCDPSession(page);
    const point = (fraction) => ({ x: box.x + box.width * fraction, y: box.y + box.height * 0.55 });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(0.1)] });
    for (const fraction of [0.25, 0.4, 0.6, 0.8]) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(fraction)] });
      await page.waitForTimeout(25);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await pageNumber(page, 3);
    await controls(page);
    await page.locator('.mr-page-picker select').selectOption('250');
    await pageNumber(page, 250);
    assert.ok(await page.locator('.mr-book-host img').count() <= 6);

    await settings(page, 'Chế độ đọc', 'scroll');
    await page.locator('.mr-scroll').waitFor();
    await pageNumber(page, 250);
    await settings(page, 'Chế độ đọc', 'book');
    await page.locator('.mr-book-stage.is-ready').waitFor();
    await pageNumber(page, 250);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForFunction(() => document.querySelectorAll(".mr-sheet-content:not([inert])").length === 2);
    await pageNumber(page, 250);
    await page.setViewportSize({ width: 390, height: 844 });
    await pageNumber(page, 250);
    await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key)).history[0]?.page === 250, personalKey);
    await page.reload();
    await page.locator('.mr-book-stage.is-ready').waitFor();
    await pageNumber(page, 250);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('failed opening image settles and can retry without hanging the book', async () => {
  const { context, page, errors } = await session();
  try {
    await page.route('**/image/0.svg', (route) => route.abort());
    await page.goto(origin + readerPath);
    await page.locator('.mr-book-stage.is-ready').waitFor();
    await page.getByRole('button', { name: 'Tải lại ảnh', exact: true }).waitFor();
    await page.unroute('**/image/0.svg');
    await page.getByRole('button', { name: 'Tải lại ảnh', exact: true }).click();
    await page.locator('[data-reader-page="1"].is-loaded').waitFor();
    await pageNumber(page, 1);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('desktop and reduced motion preserve spread, direction and instant touch turns', async () => {
  const { context, page, errors } = await session({ viewport: { width: 1280, height: 900 },
    isMobile: false, reducedMotion: 'reduce' });
  try {
    await page.goto(origin + readerPath);
    await page.locator('.mr-book-stage.is-ready').waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.mr-sheet-content:not([inert])').length === 2);
    await settings(page, 'Hướng đọc', 'ltr');
    await settings(page, 'Hiển thị', 'single');
    await page.locator('.mr-book-host').focus();
    await page.keyboard.press('ArrowRight');
    await pageNumber(page, 2);
    await page.keyboard.press('End');
    await pageNumber(page, 301);
    assert.ok(await page.locator('.mr-book-host img').count() <= 6);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('vertical strips keep banners, portrait and long pages at one width across viewports', async () => {
  const { context, page, errors } = await session();
  await context.addInitScript(key => localStorage.setItem(key, JSON.stringify({
    settings: { mode: 'scroll', fit: 'screen', width: 620, gap: false },
  })), personalKey);
  await page.route('**/image/2.svg', route => route.fulfill({ contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="3200"><rect width="100%" height="100%" fill="lightblue"/></svg>' }));
  await page.route('**/image/3.svg', route => route.fulfill({ contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000"><rect width="100%" height="100%" fill="pink"/></svg>' }));
  const widths = () => page.locator('.mr-scroll').evaluate(scroller => ({
    available: scroller.clientWidth,
    pages: [...scroller.querySelectorAll('[data-reader-page]')].slice(0, 4).map(element => {
      const image = element.querySelector('img');
      return { width: element.getBoundingClientRect().width, height: element.getBoundingClientRect().height,
        top: element.offsetTop, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight };
    }),
  }));
  try {
    await page.goto(origin + readerPath);
    await page.locator('.mr-scroll').waitFor();
    for (let number = 1; number <= 4; number++) {
      const image = page.locator(`.mr-scroll [data-reader-page="${number}"]`);
      await image.scrollIntoViewIfNeeded();
      await image.locator('img').evaluate(image => image.decode());
      await page.locator(`.mr-scroll [data-reader-page="${number}"].is-loaded`).waitFor();
    }
    for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1280, height: 900 }]) {
      await page.setViewportSize(viewport);
      const metrics = await widths();
      for (const [index, image] of metrics.pages.entries()) {
        assert.ok(Math.abs(image.width - metrics.available) < 1, `page ${index + 1} must fill the strip at ${viewport.width}px`);
        assert.ok(Math.abs(image.height - image.width * image.naturalHeight / image.naturalWidth) < 1, 'preserve image proportions without cropping');
        if (index) assert.ok(Math.abs(image.top - metrics.pages[index - 1].top - metrics.pages[index - 1].height) < 1, 'no added gaps between slices');
      }
    }
    await page.locator('.mr-scroll').focus();
    await page.keyboard.press('Shift+Tab');
    await page.getByRole('button', { name: 'Cài đặt đọc', exact: true }).click();
    const fit = page.getByLabel('Kích thước ảnh');
    assert.equal(await fit.inputValue(), 'width');
    assert.equal(await fit.locator('option[value="screen"]').count(), 0);
    await fit.selectOption('custom');
    await page.getByRole('button', { name: 'Đóng cài đặt', exact: true }).click();
    for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      const metrics = await widths();
      for (const image of metrics.pages) assert.ok(Math.abs(image.width - Math.min(620, metrics.available)) < 1, 'custom width applies to the entire strip and fits mobile');
    }
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('catalog hydrates without replacement and follow state persists', async () => {
  const { context, page, errors } = await session();
  try {
    await page.goto(origin + '/browse');
    await page.locator('.manga-card').first().waitFor();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: `Theo dõi Truyện kiểm thử 1`, exact: true }).click();
    await page.getByRole('button', { name: `Bỏ theo dõi Truyện kiểm thử 1`, exact: true }).waitFor();
    assert.ok(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).following.length === 1, personalKey));
    await page.reload();
    await page.getByRole('button', { name: `Bỏ theo dõi Truyện kiểm thử 1`, exact: true }).waitFor();
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('book engine download failure offers a working scroll fallback', async () => {
  const { context, page, errors } = await session();
  try {
    await page.route('**/*.js', async (route) => {
      const response = await route.fetch();
      // Match the engine itself rather than depending on generated chunk names.
      if ((await response.text()).includes('@openpageflip/core:')) await route.abort();
      else await route.fulfill({ response });
    });
    await page.goto(origin + readerPath);
    await page.getByRole('button', { name: 'Đọc cuộn dọc', exact: true }).click();
    await page.locator('.mr-scroll').waitFor();
    await pageNumber(page, 1);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('decorations pause when hidden and hero autoplay pauses offscreen', async () => {
  const { context, page, errors } = await session();
  try {
    await page.goto(origin);
    await page.waitForFunction(() => document.querySelector('.hero-slides')?.getAttribute('aria-live') === 'off');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForFunction(() => document.querySelector('.hero-slides')?.getAttribute('aria-live') === 'polite');
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForFunction(() => document.querySelector('[data-home-snow]')?.hasAttribute('data-motion-paused'));
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForFunction(() => !document.querySelector('[data-home-snow]')?.hasAttribute('data-motion-paused'));
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});
