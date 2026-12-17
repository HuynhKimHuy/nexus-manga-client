import assert from "node:assert/strict";
import { test } from "node:test";
import { chapterNumber, scanFolder } from "../src/lib/folder-import.ts";

const file = (path, size = 100) => ({ name: path.split("/").at(-1), webkitRelativePath: path, size, type: "" });
test("folder import recognizes image chapters and CBZ, normalizes numbers and sorts naturally", () => {
  const scan = scanFolder([
    file("Manga/Chapter 10.cbz"), file("Manga/Chapter 02/10.JPG"),
    file("Manga/Chapter 02/2.jpg"), file("Manga/1.5/01.webp"),
    file("Manga/cover.jpg"), file("Manga/Chapter 02/ComicInfo.xml"),
    file("Manga/Chapter 02/.hidden.png"), file("Manga/Chapter 02/nested/1.png"),
  ]);
  assert.deepEqual(scan.problems, []);
  assert.deepEqual(scan.chapters.map((c) => c.number), ["1.5", "2", "10"]);
  assert.deepEqual(scan.chapters[1].files.map((f) => f.name), ["2.jpg", "10.JPG"]);
  assert.equal(scan.chapters[2].archive.name, "Chapter 10.cbz");
  assert.match(scan.notices[0], /4 tệp/);
});

test("folder import blocks ambiguous duplicate chapter numbers before upload", () => {
  for (const second of ["Manga/Chapter 1.cbz", "Manga/01/2.png"]) {
    const scan = scanFolder([file("Manga/Chapter 1/1.png"), file(second)]);
    assert.match(scan.problems.join(" "), /Trùng số chương 1/);
  }
});

test("folder import rejects oversize pages, chapter count, size and empty selections", () => {
  assert.ok(scanFolder([]).problems.length);
  assert.ok(scanFolder([file("Manga/Chapter 0/1.jpg")]).problems.length);
  assert.match(scanFolder([file("Manga/1/1.png", 16 * 1024 * 1024)]).problems.join(" "), /15 MiB/);
  assert.match(scanFolder([file("Manga/1.cbz", 81 * 1024 * 1024)]).problems.join(" "), /80 MiB/);
  assert.match(scanFolder(Array.from({ length: 101 }, (_, i) => file(`Manga/1/${i}.png`))).problems.join(" "), /100 ảnh/);
});


test("folder import recognizes Vietnamese chapter folders and CBZ with Unicode normalization", () => {
  const scan = scanFolder([
    file("vuatrochoi/Chương 1.cbz"),
    file("vuatrochoi/CHƯƠNG 002.50/2.jpg"),
    file("vuatrochoi/CHƯƠNG 002.50/1.jpg"),
    file("vuatrochoi/Chương 3.cbz".normalize("NFD")),
  ]);
  assert.deepEqual(scan.problems, []);
  assert.deepEqual(scan.ignoredFiles, []);
  assert.deepEqual(scan.chapters.map((c) => c.number), ["1", "2.5", "3"]);
  assert.deepEqual(scan.chapters[1].files.map((f) => f.name), ["1.jpg", "2.jpg"]);
  for (const name of ["Chương 0", "Chương -1", "Chương 1.001", "Chương 1000000", "Chương 1 extra"]) {
    assert.equal(chapterNumber(name), null);
  }
});

test("folder import blocks Vietnamese chapter aliases with the same number", () => {
  const scan = scanFolder([file("Manga/Chương 1.cbz"), file("Manga/Chapter 01/1.jpg")]);
  assert.match(scan.problems.join(" "), /Trùng số chương 1/);
});
