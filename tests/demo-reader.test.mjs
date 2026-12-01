import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { demoChapters } from "../src/lib/demo-data.ts";
import {
  bookImageWindow,
  visibleBookPages,
} from "../src/lib/reader-settings.ts";

test("Jujutsu Kaisen demo has nine distinct decodable local page images", async () => {
  const chapter = demoChapters("jujutsu-kaisen").find(
    (chapter) => chapter.id === "1",
  );
  assert.ok(chapter);
  assert.equal(chapter.pages.length, 9);
  const hashes = new Set();
  for (const path of chapter.pages) {
    const bytes = await readFile(new URL(`../public${path}`, import.meta.url));
    const metadata = await sharp(bytes).metadata();
    assert.equal(metadata.format, "jpeg");
    assert.ok(metadata.width >= 600 && metadata.height >= 800);
    await sharp(bytes).resize(40).raw().toBuffer();
    hashes.add(createHash("sha256").update(bytes).digest("hex"));
  }
  assert.equal(hashes.size, 9, "All pages must have different image content");
});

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
