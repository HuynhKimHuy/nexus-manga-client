import assert from "node:assert/strict";
import { test } from "node:test";
import { pageProgress, resumePage } from "../src/lib/reading-progress.ts";

test("book resumes the saved page instead of rounding a spread's progress", () => {
  assert.equal(resumePage({ page: 3, progress: 80 }, 5), 3);
  assert.equal(resumePage({ page: 5, progress: 100 }, 5), 5);
});

test("existing scroll history without a page still resumes", () => {
  assert.equal(resumePage({ progress: 50 }, 20), 10);
  assert.equal(resumePage({ progress: 100 }, 20), 20);
  assert.equal(resumePage(undefined, 20), 1);
});

test("resume clamps stale pages and handles invalid stored values", () => {
  assert.equal(resumePage({ page: 99, progress: 100 }, 3), 3);
  assert.equal(resumePage({ page: -1, progress: 50 }, 20), 10);
  assert.equal(resumePage({ page: 2.5, progress: 50 }, 20), 10);
  assert.equal(resumePage({ progress: Number.NaN }, 20), 1);
  assert.equal(resumePage({ progress: -40 }, 20), 1);
  assert.equal(resumePage({ progress: 50 }, 0), 1);
});

test("progress accounts for both pages in a spread and an odd final page", () => {
  assert.equal(pageProgress(2, 5), 40);
  assert.equal(pageProgress(4, 5), 80);
  assert.equal(pageProgress(5, 5), 100);
  assert.equal(pageProgress(1, 1), 100);
  assert.equal(pageProgress(1, 0), 0);
  assert.equal(pageProgress(9, 5), 100);
});
