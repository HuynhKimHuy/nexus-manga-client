import assert from "node:assert/strict";
import { test } from "node:test";
import { editableComicTypes, groupComicsByType, parseComicTypes } from "../src/lib/comic-type-groups.mjs";

const options = [
  { value: "manga", label: "Manga" },
  { value: "manhwa", label: "Manhwa" },
  { value: "manhua", label: "Manhua" },
  { value: "unknown", label: "Chưa phân loại" },
];

test("home shelves partition actual comic types, order by newest update, and leave genres independent", () => {
  const records = [
    { id: "old", comicType: "manga", updatedAt: "2026-11-01", genres: ["Hành động"] },
    { id: "korean", comicType: "manhwa", updatedAt: "2026-12-01", genres: ["Hành động"] },
    { id: "new", comicType: "manga", updatedAt: "2026-12-02", genres: ["Lãng mạn"] },
    { id: "chinese", comicType: "manhua", updatedAt: "2026-12-03", genres: [] },
  ];
  const before = structuredClone(records);
  const groups = groupComicsByType(records, options);
  assert.deepEqual(groups.map((group) => group.mangas.map((manga) => manga.id)), [["new", "old"], ["korean"], ["chinese"], []]);
  assert.deepEqual(records, before);
  assert.equal(groups.flatMap((group) => group.mangas).length, records.length);
});

test("legacy and unsupported classifications stay in unknown without guessing from titles or genres", () => {
  const records = [
    { id: "legacy", title: "Manga Nhật Bản", updatedAt: "2026-12-01", genres: ["Manhwa"] },
    { id: "unsupported", comicType: "webtoon", updatedAt: "2026-12-03" },
    { id: "null", comicType: null, updatedAt: "2026-12-02" },
  ];
  const groups = groupComicsByType(records, options);
  assert.ok(groups.slice(0, 3).every((group) => group.mangas.length === 0));
  assert.deepEqual(groups[3].mangas.map((record) => record.id), ["unsupported", "null", "legacy"]);
});

test("empty groups remain truthful and metadata ordering and labels control shelf ordering", () => {
  const custom = [options[2], { value: "manga", label: "Truyện Nhật" }];
  const groups = groupComicsByType([], custom);
  assert.deepEqual(groups, custom.map((type) => ({ ...type, mangas: [] })));
  assert.deepEqual(groupComicsByType([{ comicType: "manga", updatedAt: "2026-12-01" }], []), []);
});

test("option validation rejects duplicates, empty labels, and unsafe or unknown enum keys", () => {
  assert.deepEqual(parseComicTypes({ data: options }), options);
  assert.deepEqual(parseComicTypes([{ value: "manga", label: "  Manga  " }]), [options[0]]);
  for (const payload of [[options[0], options[0]], [null], [{value: "constructor", label: "Bad"}], [{value: "manga", label: "  "}], [{label: "Manga"}]]) {
    assert.throws(() => parseComicTypes(payload), /chưa hợp lệ/);
  }
});


test("editing retains every supported type before metadata arrives and preserves API labels", () => {
  const fallback = editableComicTypes([]);
  assert.deepEqual(fallback.map((option) => option.value), ["manga", "manhwa", "manhua", "comic", "vietnamese", "other", "unknown"]);
  const partial = editableComicTypes([{ value: "manhua", label: "Truyện Trung Quốc" }]);
  assert.equal(partial.find((option) => option.value === "manhua").label, "Truyện Trung Quốc");
  assert.equal(partial.find((option) => option.value === "manhwa").label, "Manhwa");
});
