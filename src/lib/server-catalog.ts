import "server-only";

import { cache } from "react";
import { connection } from "next/server";
import { loadCatalog, loadChapters, loadComicTypes } from "./api";

// Deduplicate layout, metadata and page reads within a request, without caching
// an unavailable backend or baking the development catalog into a Docker image.
export const getServerCatalog = cache(async () => {
  await connection();
  return loadCatalog();
});

export const getServerComicTypes = cache(async () => {
  await connection();
  return loadComicTypes();
});

export const getServerChapters = cache(async (mangaId: string) => {
  await connection();
  return loadChapters(mangaId);
});
