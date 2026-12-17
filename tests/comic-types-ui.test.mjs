import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

// Render the real client component with controlled provider results. This catches
// fields disappearing during metadata failures without needing a running API.
const require = createRequire(import.meta.url);
let context;
const filename = new URL("../src/components/comic-types.tsx", import.meta.url);
const source = ts.transpileModule(readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;
const compiledModule = { exports: {} };
const load = (name) => {
  if (name === "./providers") return { useCatalog: () => context };
  if (name === "@/lib/comic-types.mjs") return require("../src/lib/comic-types.mjs");
  if (name === "@/lib/comic-type-groups.mjs") return require("../src/lib/comic-type-groups.mjs");
  if (name.endsWith(".module.css")) return { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) };
  if (name === "./ui") return {
    SectionHeading: ({ title, href }) => React.createElement("h2", null, React.createElement("a", { href }, title)),
    MangaCard: ({ manga }) => React.createElement("article", { "data-manga": manga.id }, manga.title),
  };
  return require(name);
};
new Function("require", "module", "exports", source)(load, compiledModule, compiledModule.exports);
const { ComicTypeField, ComicTypeShelves } = compiledModule.exports;

test("classification select stays visible and selected while metadata is loading or unavailable", () => {
  for (const state of [{ comicTypesLoading: true }, { comicTypesError: "API trả về lỗi 404." }, {}]) {
    context = { comicTypes: [], retryComicTypes: () => {}, ...state };
    const markup = renderToStaticMarkup(React.createElement("form", null, React.createElement(ComicTypeField, { value: "manhua", onChange: () => {} })));
    assert.match(markup, /<select[^>]*name="comicType"/);
    assert.match(markup, /<option value="manhua" selected="">Manhua<\/option>/);
    assert.match(markup, /<option value="manga">Manga<\/option>/);
    assert.match(markup, /<option value="manhwa">Manhwa<\/option>/);
    assert.ok(!markup.includes("disabled="));
  }
});

test("home renders story sections directly, without category tiles or empty sections", () => {
  context = {
    comicTypes: [{ value: "manga", label: "Manga" }, { value: "manhwa", label: "Manhwa" }, { value: "manhua", label: "Manhua" }],
    mangas: Array.from({ length: 8 }, (_, index) => ({ id: String(index), title: `Truyện ${index}`, comicType: index === 7 ? "manhwa" : "manga", updatedAt: `2026-12-${10 + index}` })),
  };
  const markup = renderToStaticMarkup(React.createElement(ComicTypeShelves));
  assert.match(markup, /aria-label="Truyện Manga"/);
  assert.match(markup, /aria-label="Truyện Manhwa"/);
  assert.ok(!markup.includes('aria-label="Truyện Manhua"'));
  assert.ok(!markup.includes("<nav"));
  assert.equal((markup.match(/<article/g) ?? []).length, 7);
  context.mangas = [];
  assert.equal(renderToStaticMarkup(React.createElement(ComicTypeShelves)), "");
});
