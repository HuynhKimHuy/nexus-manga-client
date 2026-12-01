import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { loadCatalog, loadChapters } from "../src/lib/api.ts";

const originalFetch = globalThis.fetch;
const originalBase = process.env.NEXUS_API_URL;
const mangaId = "550e8400-e29b-41d4-a716-446655440000";
const manga = {
  id: mangaId,
  slug: "sample",
  title: "Sample",
  coverImage: null,
  author: null,
  status: "ongoing",
  rating: "4.75",
  views: "12345",
  releaseYear: 2024,
  updatedAt: "2026-11-22T10:00:00Z",
};
const json = (data) =>
  new Response(JSON.stringify(data), {
    headers: { "content-type": "application/json" },
  });

beforeEach(() => {
  process.env.NEXUS_API_URL = "http://api.example.test/";
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalBase === undefined) delete process.env.NEXUS_API_URL;
  else process.env.NEXUS_API_URL = originalBase;
});

test("catalog follows the existing pagination contract and maps database numeric strings", async () => {
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, cache: options.cache });
    const page = Number(new URL(url).searchParams.get("page"));
    return json({
      data: [{ ...manga, id: `${mangaId}-${page}` }],
      meta: { totalPages: 2 },
    });
  };
  const result = await loadCatalog();
  assert.equal(result.error, undefined);
  assert.equal(result.data.length, 2);
  assert.equal(result.data[0].rating, 4.75);
  assert.equal(result.data[0].views, 12345);
  assert.equal(result.data[0].cover, null);
  assert.deepEqual(result.data[0].genres, []);
  assert.deepEqual(requests, [
    {
      url: "http://api.example.test/mangas?limit=50&page=1",
      cache: "no-store",
    },
    {
      url: "http://api.example.test/mangas?limit=50&page=2",
      cache: "no-store",
    },
  ]);
});

test("chapter loading requests only published chapters and sorts decimal chapter numbers", async () => {
  let request;
  globalThis.fetch = async (url) => {
    request = url;
    return json({
      data: [
        {
          id: "chapter-2",
          mangaId,
          number: "2.00",
          title: null,
          updatedAt: manga.updatedAt,
        },
        {
          id: "chapter-10",
          mangaId,
          number: "10.50",
          title: "Next",
          updatedAt: manga.updatedAt,
        },
      ],
      meta: { totalPages: 1 },
    });
  };
  const result = await loadChapters(mangaId);
  assert.equal(
    request,
    `http://api.example.test/mangas/${mangaId}/chapters?status=published&limit=50&page=1`,
  );
  assert.deepEqual(
    result.data.map((chapter) => chapter.number),
    [10.5, 2],
  );
  assert.deepEqual(result.data[0].pages, []);
});

test("invalid chapter identifiers never reach the backend", async () => {
  globalThis.fetch = async () => {
    assert.fail("Unexpected API request");
  };
  const result = await loadChapters("../mangas");
  assert.deepEqual(result.data, []);
  assert.ok(result.error);
});

test("live API failures are reported instead of being replaced with sample manga", async () => {
  globalThis.fetch = async () => new Response(null, { status: 503 });
  const result = await loadCatalog();
  assert.deepEqual(result.data, []);
  assert.match(result.error, /503/);
});

test("connection failures produce a useful retry message", async () => {
  globalThis.fetch = async () => {
    throw new TypeError("fetch failed");
  };
  const result = await loadChapters(mangaId);
  assert.deepEqual(result.data, []);
  assert.match(result.error, /kết nối/);
});

test("empty API collections remain empty", async () => {
  globalThis.fetch = async () => json({ data: [], meta: { totalPages: 0 } });
  assert.deepEqual(await loadCatalog(), { data: [] });
});

test("default configuration uses the real local backend", async () => {
  delete process.env.NEXUS_API_URL;
  let request;
  globalThis.fetch = async (url) => {
    request = url;
    return json({ data: [], meta: { totalPages: 0 } });
  };
  assert.deepEqual(await loadCatalog(), { data: [] });
  assert.equal(request, "http://localhost:3000/mangas?limit=50&page=1");
});

test("malformed JSON is surfaced as a loading error", async () => {
  globalThis.fetch = async () => new Response("not json");
  const result = await loadCatalog();
  assert.deepEqual(result.data, []);
  assert.ok(result.error);
});

const chapterId = "550e8400-e29b-41d4-a716-446655440001";
test("reader loads selected chapter images in reading order and preserves signed URLs", async () => {
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(url);
    if (url.endsWith("/pages")) return json([
      { pageNumber: 2, url: "https://images.test/2?signature=abc&expires=123" },
      { pageNumber: 1, url: "https://images.test/1" },
    ]);
    return json({ data: [{ id: chapterId, mangaId, number: "1", title: null, updatedAt: manga.updatedAt }], meta: { totalPages: 1 } });
  };
  const result = await loadChapters(mangaId, chapterId);
  assert.equal(result.error, undefined);
  assert.deepEqual(result.data[0].pages, ["https://images.test/1", "https://images.test/2?signature=abc&expires=123"]);
  assert.equal(requests.length, 2);
  assert.equal(requests[1], `http://api.example.test/mangas/${mangaId}/chapters/${chapterId}/pages`);
});

test("unknown or unpublished chapters never request images", async () => {
  globalThis.fetch = async (url) => {
    assert.ok(!url.endsWith("/pages"));
    return json({ data: [], meta: { totalPages: 0 } });
  };
  assert.deepEqual(await loadChapters(mangaId, chapterId), { data: [] });
});

test("page endpoint failure is surfaced for retry", async () => {
  globalThis.fetch = async (url) => url.endsWith("/pages")
    ? new Response(null, { status: 503 })
    : json({ data: [{ id: chapterId, number: "1" }], meta: { totalPages: 1 } });
  const result = await loadChapters(mangaId, chapterId);
  assert.deepEqual(result.data, []);
  assert.match(result.error, /503/);
});
