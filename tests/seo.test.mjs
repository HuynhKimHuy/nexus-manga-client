import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { mangaStructuredData, pageMetadata, serializeJsonLd, siteConfig } from "../src/lib/seo.ts";

const originalUrl = process.env.NEXUS_SITE_URL;
const originalIndexing = process.env.NEXUS_SEO_INDEXING;
beforeEach(() => {
  delete process.env.NEXUS_SITE_URL;
  delete process.env.NEXUS_SEO_INDEXING;
});
afterEach(() => {
  if (originalUrl === undefined) delete process.env.NEXUS_SITE_URL;
  else process.env.NEXUS_SITE_URL = originalUrl;
  if (originalIndexing === undefined) delete process.env.NEXUS_SEO_INDEXING;
  else process.env.NEXUS_SEO_INDEXING = originalIndexing;
});

test("local and unconfigured sites are not indexed", () => {
  assert.equal(siteConfig().indexable, false);
  for (const origin of ["http://localhost:3001", "http://127.0.0.1:3001", "http://[::1]:3001"]) {
    process.env.NEXUS_SITE_URL = origin;
    assert.equal(siteConfig().indexable, false);
  }
});

test("public domain enables indexing with an explicit staging opt-out", () => {
  process.env.NEXUS_SITE_URL = "https://manga.example.com/path?tracking=test";
  assert.equal(siteConfig().url.href, "https://manga.example.com/");
  assert.equal(siteConfig().indexable, true);
  process.env.NEXUS_SEO_INDEXING = "false";
  assert.equal(siteConfig().indexable, false);
  process.env.NEXUS_SITE_URL = "javascript:alert(1)";
  assert.throws(siteConfig, /http or https/);
});

test("metadata gives each page a canonical and matching share titles with noindex for search", () => {
  process.env.NEXUS_SITE_URL = "https://manga.example.com";
  const page = pageMetadata({ title: "Khám phá manga", description: "Tìm manga", path: "/browse" });
  assert.equal(page.alternates.canonical, "/browse");
  assert.equal(page.openGraph.url, "/browse");
  assert.equal(page.twitter.title, page.openGraph.title);
  assert.equal(page.robots.index, true);
  const search = pageMetadata({ title: "Tìm kiếm", description: "Kết quả", path: "/browse", noindex: true });
  assert.equal(search.robots.index, false);
  assert.equal(search.robots.follow, true);
});

test("comic structured data uses real facts and cannot break out of its script element", () => {
  process.env.NEXUS_SITE_URL = "https://manga.example.com";
  const manga = {
    id: "sample-id", title: '</script><script>alert("xss")</script>', author: "Author",
    cover: "https://images.example.com/cover.jpg", genres: [], rating: 0, views: 0,
  };
  const data = mangaStructuredData(manga);
  const comic = data["@graph"][0];
  assert.equal(comic["@type"], "ComicSeries");
  assert.equal(comic.url, "https://manga.example.com/manga/sample-id");
  assert.equal(comic.author.name, "Author");
  assert.equal(comic.aggregateRating, undefined);
  assert.equal(data["@graph"][1].itemListElement.length, 3);
  const encoded = serializeJsonLd(data);
  assert.ok(!encoded.includes("</script>"));
  assert.deepEqual(JSON.parse(encoded), data);
});
