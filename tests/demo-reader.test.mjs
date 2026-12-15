import assert from "node:assert/strict";
import { test } from "node:test";
import { demoChapters } from "../src/lib/demo-data.ts";
import {
  bookImageWindow,
  visibleBookPages,
} from "../src/lib/reader-settings.ts";

test("demo supports five desktop spreads, final singleton and adjacent chapters", () => {
  const chapters = demoChapters("jujutsu-kaisen");
  assert.ok(chapters.some((chapter) => chapter.id === "2"));
  const count = chapters.find((chapter) => chapter.id === "1").pages.length;
  const spreads = [];
  for (let first = 1; first <= count; first += 2) {
    const range = visibleBookPages(first, count, true);
    const window = bookImageWindow(range.first, range.last, count);
    assert.ok(window.end - window.start + 1 <= 6);
    spreads.push([range.first, range.last]);
  }
  assert.deepEqual(spreads, [
    [1, 2],
    [3, 4],
    [5, 6],
    [7, 8],
    [9, 9],
  ]);
});
