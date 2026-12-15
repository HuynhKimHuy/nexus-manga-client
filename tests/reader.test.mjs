import assert from "node:assert/strict";
import { test } from "node:test";
import { computeFold, computeLayout } from "@openpageflip/core";
import {
  bookImageWindow,
  bookPageRatio,
  normalizeReaderSettings,
  pageArrow,
  visibleBookPages,
} from "../src/lib/reader-settings.ts";

test("old stored preferences migrate without losing width, mode or theme", () => {
  const settings = normalizeReaderSettings({
    mode: "scroll",
    width: 940,
    theme: "light",
    gap: true,
  });
  assert.equal(settings.width, 940);
  assert.equal(settings.mode, "scroll");
  assert.equal(settings.theme, "light");
  assert.equal(settings.direction, "rtl");
  assert.equal(settings.display, "double");
  assert.equal(settings.animation, true);
  assert.equal(settings.gap, true);
});

test("invalid preferences fall back safely; explicit animation off persists", () => {
  for (const input of [
    null,
    undefined,
    [],
    "broken",
    { width: NaN },
    { width: Infinity },
  ]) {
    assert.equal(normalizeReaderSettings(input).width, 760);
  }
  const settings = normalizeReaderSettings({
    width: 9999,
    direction: "ltr",
    display: "single",
    animation: false,
    theme: "black",
    fit: "width",
  });
  assert.equal(settings.width, 1080);
  assert.equal(settings.direction, "ltr");
  assert.equal(settings.display, "single");
  assert.equal(settings.animation, false);
  assert.equal(settings.theme, "black");
  assert.equal(settings.fit, "width");
});

test("single pages and odd/even chapter lengths report only pages actually shown", () => {
  assert.deepEqual(visibleBookPages(1, 50, true), { first: 1, last: 2 });
  assert.deepEqual(visibleBookPages(2, 50, true), { first: 2, last: 3 });
  assert.deepEqual(visibleBookPages(50, 50, true), { first: 50, last: 50 });
  assert.deepEqual(visibleBookPages(50, 51, true), { first: 50, last: 51 });
  assert.deepEqual(visibleBookPages(1, 1, true), { first: 1, last: 1 });
  assert.deepEqual(visibleBookPages(3, 50, false), { first: 3, last: 3 });
});

test("image window is bounded for long chapters and includes neighboring spreads", () => {
  for (const count of [1, 2, 3, 50, 301]) {
    for (let first = 1; first <= count; first++) {
      const range = visibleBookPages(first, count, true);
      const window = bookImageWindow(range.first, range.last, count);
      assert.ok(window.start >= 0);
      assert.ok(window.end < count);
      assert.ok(window.end - window.start + 1 <= 6);
      assert.ok(window.start <= first - 1 && window.end >= range.last - 1);
      if (first > 2) assert.ok(window.start <= first - 3);
      if (range.last + 2 <= count) assert.ok(window.end >= range.last + 1);
    }
  }
});

test("arrow keys follow manga reading direction", () => {
  assert.equal(pageArrow("ArrowLeft", "rtl"), 1);
  assert.equal(pageArrow("ArrowRight", "rtl"), -1);
  assert.equal(pageArrow("ArrowLeft", "ltr"), -1);
  assert.equal(pageArrow("ArrowRight", "ltr"), 1);
  assert.equal(pageArrow("Escape", "rtl"), 0);
});

test("engine fits pages inside phone, tablet, short landscape and desktop viewports", () => {
  for (const [width, height] of [
    [312, 460],
    [382, 740],
    [752, 920],
    [836, 286],
    [1432, 796],
    [2552, 1300],
  ]) {
    for (const binding of ["left", "right"]) {
      const layout = computeLayout(width, height, {
        width: 764,
        height: 1200,
        minWidth: 1,
        maxWidth: 8192,
        size: "stretch",
        layout: width >= 760 ? "spread" : "single",
        binding,
      });
      const visibleWidth =
        layout.rect.pageWidth * (layout.orientation === "landscape" ? 2 : 1);
      assert.ok(visibleWidth <= width + 0.01);
      assert.ok(layout.rect.height <= height + 0.01);
      assert.ok(
        Math.abs(layout.rect.pageWidth / layout.rect.height - 764 / 1200) <
          0.00001,
      );
    }
  }
});

test("book paper follows the visible pages rather than the chapter's landscape intro banner", () => {
  const dimensions = [1000 / 500, 1000 / 500, ...Array(12).fill(764 / 1200)];
  assert.equal(bookPageRatio(dimensions.slice(0, 2)), 2);
  assert.equal(bookPageRatio(dimensions.slice(10, 12)), 764 / 1200);
  assert.equal(bookPageRatio([2, 764 / 1200]), 764 / 1200);
  assert.equal(bookPageRatio([undefined, undefined]), 764 / 1200);
  assert.equal(bookPageRatio([NaN, Infinity, 0, -1]), 764 / 1200);

  const layout = computeLayout(1880, 838, {
    width: 1200 * bookPageRatio(dimensions.slice(10, 12)),
    height: 1200,
    size: "stretch", minWidth: 1, maxWidth: 8192,
    layout: "spread", binding: "right",
  });
  assert.equal(layout.rect.height, 838);
  assert.ok(Math.abs(layout.rect.pageWidth - 838 * 764 / 1200) < 0.01);
});

test("page curl deforms clip geometry as the drag moves, exposing the next page", () => {
  const input = {
    direction: "forward",
    corner: "bottom",
    pageWidth: 400,
    pageHeight: 600,
  };
  const early = computeFold({ ...input, point: { x: 350, y: 550 } });
  const halfway = computeFold({ ...input, point: { x: 80, y: 420 } });
  assert.ok(early && halfway);
  assert.notDeepEqual(early.flippingClip, halfway.flippingClip);
  assert.notDeepEqual(early.bottomClip, halfway.bottomClip);
  assert.ok(halfway.progress > early.progress);
  assert.ok(halfway.flippingClip.length >= 3);
  assert.ok(halfway.bottomClip.length >= 3);
  assert.notEqual(early.angle, halfway.angle);
});
