import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { loadBrowseCatalog, loadCatalog, loadChapters, loadComicTypes } from "../src/lib/api.ts";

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

test("catalog uses the versioned backend pagination contract and maps database numeric strings", async () => {
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, cache: options.cache });
    const page = Number(new URL(url).searchParams.get("page"));
    return json({
      success: true,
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
      url: "http://api.example.test/api/v1/mangas?limit=50&page=1",
      cache: "no-store",
    },
    {
      url: "http://api.example.test/api/v1/mangas?limit=50&page=2",
      cache: "no-store",
    },
  ]);
});

test("catalog maps genre names returned by the current backend", async () => {
  globalThis.fetch = async () => json({
    data: [{ ...manga, genres: [{ id: "genre-id", name: "Hành động", slug: "action" }] }],
    meta: { totalPages: 1 },
  });
  const result = await loadCatalog();
  assert.equal(result.error, undefined);
  assert.deepEqual(result.data[0].genres, ["Hành động"]);
});

test("browse calls the existing controller with a genre slug and reads every candidate page", async () => {
  const requests = [];
  globalThis.fetch = async (url) => {
    const parsed = new URL(url);
    requests.push(parsed);
    if (parsed.pathname.endsWith('/genres')) return json({ data: [{ name: 'Hành động', slug: 'action' }] });
    return json({ data: [manga], meta: { totalPages: 2 } });
  };
  const result = await loadBrowseCatalog({ comicType: 'manhwa', statuses: ['completed'], genres: ['Hành động', 'Phiêu lưu'] });
  assert.equal(result.error, undefined);
  assert.equal(result.data.length, 2);
  assert.equal(requests[0].pathname, '/api/v1/genres');
  for (const [index, url] of requests.slice(1).entries()) {
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      comicType: 'manhwa', status: 'completed', genre: 'action', limit: '50', page: String(index + 1),
    });
  }
});

test("browse broadens multi-status queries without sending unsupported API parameters", async () => {
  let request;
  globalThis.fetch = async (url) => {
    request = new URL(url);
    return json({ data: [{ ...manga, author: 'Tác giả' }], meta: { totalPages: 1 } });
  };
  const result = await loadBrowseCatalog({ comicType: '', statuses: ['ongoing', 'completed'], genres: [], q: 'Tác giả', sort: 'rating' });
  assert.equal(result.data[0].author, 'Tác giả');
  assert.deepEqual(Object.fromEntries(request.searchParams), { limit: '50', page: '1' });
});

test("browse can still filter catalog genre names when genre metadata fails", async () => {
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(url);
    if (url.endsWith('/genres')) return new Response('', { status: 503 });
    return json({ data: [{ ...manga, genres: [{ name: 'Hành động' }] }], meta: { totalPages: 1 } });
  };
  const result = await loadBrowseCatalog({ comicType: '', statuses: [], genres: ['Hành động'] });
  assert.equal(result.error, undefined);
  assert.deepEqual(result.data[0].genres, ['Hành động']);
  assert.equal(requests[1], 'http://api.example.test/api/v1/mangas?limit=50&page=1');
});

test("browse reports controller failures rather than pretending there are no matches", async () => {
  globalThis.fetch = async () => new Response('', { status: 503 });
  const result = await loadBrowseCatalog({ comicType: 'manga', statuses: [], genres: [] });
  assert.equal(result.error, 'API trả về lỗi 503.');
  assert.deepEqual(result.data, []);
});

test("catalog retains Vietnamese descriptions and paragraph breaks", async () => {
  const description = "Một hành trình mới.\n\nNhững người bạn cùng khám phá thế giới.";
  globalThis.fetch = async () => json({
    data: [{ ...manga, description }], meta: { totalPages: 1 },
  });
  const result = await loadCatalog();
  assert.equal(result.error, undefined);
  assert.equal(result.data[0].description, description);
});

test("catalog accepts absent, null, and empty descriptions for older manga", async () => {
  for (const description of [undefined, null, "", "  \n "]) {
    globalThis.fetch = async () => json({
      data: [{ ...manga, description }], meta: { totalPages: 1 },
    });
    const result = await loadCatalog();
    assert.equal(result.error, undefined);
    assert.equal(result.data[0].description, undefined);
  }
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
    `http://api.example.test/api/v1/mangas/${mangaId}/chapters?status=published&limit=50&page=1`,
  );
  assert.deepEqual(
    result.data.map((chapter) => chapter.number),
    [10.5, 2],
  );
  assert.deepEqual(result.data[0].pages, []);
});

test("an explicitly unversioned backend loads all published chapters through the configured prefix", async () => {
  const originalPrefix = process.env.NEXUS_API_PREFIX;
  process.env.NEXUS_API_PREFIX = "/";
  try {
    globalThis.fetch = async (url) => {
      assert.equal(url, `http://api.example.test/mangas/${mangaId}/chapters?status=published&limit=50&page=1`);
      return json({
        data: [1, 2, 3, 4].map((number) => ({ id: `chapter-${number}`, mangaId, number: `${number}.00`, title: `Chương ${number}`, updatedAt: manga.updatedAt })),
        meta: { totalPages: 1 },
      });
    };
    const result = await loadChapters(mangaId);
    assert.equal(result.error, undefined);
    assert.deepEqual(result.data.map((chapter) => chapter.number), [4, 3, 2, 1]);
  } finally {
    if (originalPrefix === undefined) delete process.env.NEXUS_API_PREFIX;
    else process.env.NEXUS_API_PREFIX = originalPrefix;
  }
});

test("invalid chapter identifiers never reach the backend", async () => {
  globalThis.fetch = async () => {
    assert.fail("Unexpected API request");
  };
  const result = await loadChapters("../mangas");
  assert.deepEqual(result.data, []);
  assert.ok(result.error);
});

test("legacy chapter pages returned as a plain array retain reading order", async () => {
  const chapterId = "550e8400-e29b-41d4-a716-446655440001";
  globalThis.fetch = async (url) => url.includes("/pages")
    ? json([{ pageNumber: 2, url: "https://images.example.test/2.jpg" }, { pageNumber: 1, url: "https://images.example.test/1.jpg" }])
    : json({ data: [{ id: chapterId, mangaId, number: "4.00", title: "Chương 4", updatedAt: manga.updatedAt }], meta: { totalPages: 1 } });
  const result = await loadChapters(mangaId, chapterId);
  assert.equal(result.error, undefined);
  assert.deepEqual(result.data[0].pages, ["https://images.example.test/1.jpg", "https://images.example.test/2.jpg"]);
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
  assert.equal(request, "http://localhost:3000/api/v1/mangas?limit=50&page=1");
});

test("configured versioned API URLs do not duplicate the prefix", async () => {
  for (const base of ["http://api.example.test/api/v1", "http://api.example.test/api/v1/", " http://api.example.test/api/v1/// "]) {
    process.env.NEXUS_API_URL = base;
    globalThis.fetch = async (url) => {
      assert.equal(url, "http://api.example.test/api/v1/mangas?limit=50&page=1");
      return json({ success: true, data: [], meta: { totalPages: 0 } });
    };
    assert.deepEqual(await loadCatalog(), { data: [] });
  }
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
    if (url.endsWith("/pages")) return json({ success: true, data: [
      { pageNumber: 2, url: "https://images.test/2?signature=abc&expires=123" },
      { pageNumber: 1, url: "https://images.test/1" },
    ], meta: null });
    return json({ data: [{ id: chapterId, mangaId, number: "1", title: null, updatedAt: manga.updatedAt }], meta: { totalPages: 1 } });
  };
  const result = await loadChapters(mangaId, chapterId);
  assert.equal(result.error, undefined);
  assert.deepEqual(result.data[0].pages, ["https://images.test/1", "https://images.test/2?signature=abc&expires=123"]);
  assert.equal(requests.length, 2);
  assert.equal(requests[1], `http://api.example.test/api/v1/mangas/${mangaId}/chapters/${chapterId}/pages`);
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


test("catalog keeps comic classification separate from genres and supports older responses", async () => {
  const types = ["manga", "manhwa", "manhua", "comic", "vietnamese", "other", "unknown"];
  globalThis.fetch = async () => json({ data: [
    ...types.map((comicType) => ({ ...manga, comicType, genres: [{ name: "Hành động" }] })),
    manga, { ...manga, comicType: null }, { ...manga, comicType: "webtoon" },
  ], meta: { totalPages: 1 } });
  const result = await loadCatalog();
  assert.deepEqual(result.data.map((record) => record.comicType), [...types, "unknown", "unknown", "unknown"]);
  assert.ok(result.data.slice(0, types.length).every((record) => record.genres[0] === "Hành động"));
});


test("comic type options use the public endpoint and preserve backend labels and order", async () => {
  const options = [{ value: "manhwa", label: "Manhwa Hàn Quốc" }, { value: "manga", label: "Manga Nhật Bản" }, { value: "unknown", label: "Chưa phân loại" }];
  globalThis.fetch = async (url, config) => {
    assert.equal(url, "http://api.example.test/api/v1/mangas/comic-types");
    assert.equal(config.cache, "no-store");
    assert.equal(config.headers, undefined);
    return json({ success: true, data: options, meta: null });
  };
  assert.deepEqual(await loadComicTypes(), { data: options });
});

test("classification API failure does not hide the available catalog or invent options", async () => {
  globalThis.fetch = async (url) => url.endsWith("/comic-types")
    ? new Response(null, { status: 503 })
    : json({ data: [manga], meta: { totalPages: 1 } });
  const [types, catalog] = await Promise.all([loadComicTypes(), loadCatalog()]);
  assert.deepEqual(types.data, []);
  assert.match(types.error, /503/);
  assert.equal(catalog.data[0].id, mangaId);
  assert.equal(catalog.error, undefined);
});

test("malformed classification responses return a retryable error", async () => {
  for (const payload of [null, {}, { data: [] }, { data: [{ value: "webtoon", label: "Webtoon" }] }, { data: [{ value: "manga", label: "" }] }]) {
    globalThis.fetch = async () => json(payload);
    const result = await loadComicTypes();
    assert.deepEqual(result.data, []);
    assert.match(result.error, /chưa hợp lệ/);
  }
  globalThis.fetch = async () => { throw new TypeError("offline"); };
  assert.match((await loadComicTypes()).error, /Không thể kết nối/);
});
