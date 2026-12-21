"use server";

import type { Chapter, ComicTypeOption, Manga, MangaStatus } from "./types";
import { isComicType, normalizeComicType } from "./comic-types.mjs";
import { statusLabels } from "./types.ts";
import { parseComicTypes } from "./comic-type-groups.mjs";
import { apiBase } from "./api-base.mjs";

interface ApiManga {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  coverImage: string | null;
  author: string | null;
  status: MangaStatus;
  comicType?: string;
  rating: string;
  views: string;
  releaseYear: number | null;
  updatedAt: string;
  genres?: { name: string }[];
}
interface ApiChapter {
  id: string;
  mangaId: string;
  number: string;
  title: string | null;
  updatedAt: string;
}
interface ApiPage<T> {
  data: T[];
  meta: { totalPages: number };
}

async function get<T>(path: string): Promise<T> {
  try {
    const response = await fetch(`${apiBase()}${path}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`API trả về lỗi ${response.status}.`);
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("API trả"))
      throw error;
    throw new Error("Không thể kết nối máy chủ truyện. Vui lòng thử lại.");
  }
}

async function allPages<T>(path: string): Promise<T[]> {
  const separator = path.includes("?") ? "&" : "?";
  const first = await get<ApiPage<T>>(`${path}${separator}limit=50&page=1`);
  const entries = [...first.data];
  for (let page = 2; page <= first.meta.totalPages; page++) {
    const next = await get<ApiPage<T>>(
      `${path}${separator}limit=50&page=${page}`,
    );
    entries.push(...next.data);
  }
  return entries;
}

export async function loadComicTypes(): Promise<{ data: ComicTypeOption[]; error?: string }> {
  try {
    return { data: parseComicTypes(await get<unknown>("/mangas/comic-types")) };
  } catch (error) {
    return { data: [], error: error instanceof Error ? error.message : "Không thể tải loại truyện." };
  }
}

export async function loadCatalog(): Promise<{
  data: Manga[];
  error?: string;
}> {
  return fetchCatalog("/mangas");
}

// The existing controller accepts one status and one genre slug. Broaden the
// candidate set for multi-selects; the browse page applies the remaining rules.
export async function loadBrowseCatalog(filters: {
  comicType: string;
  statuses: string[];
  genres: string[];
}): Promise<{ data: Manga[]; error?: string }> {
  const query = new URLSearchParams();
  if (isComicType(filters.comicType)) query.set("comicType", filters.comicType);
  if (filters.statuses.length === 1 && Object.hasOwn(statusLabels, filters.statuses[0])) {
    query.set("status", filters.statuses[0]);
  }
  if (filters.genres.length) {
    try {
      const response = await get<{ data: { name: string; slug: string }[] }>("/genres");
      const genre = response.data.find((item) => filters.genres.includes(item.name));
      if (genre) query.set("genre", genre.slug);
    } catch {
      // Metadata failure must not prevent filtering by the catalog's genre names.
    }
  }
  // Backend search only matches titles. Keep author search on the full candidate
  // set so that the existing title/author search continues to work.
  return fetchCatalog(`/mangas${query.size ? `?${query}` : ""}`);
}

async function fetchCatalog(path: string): Promise<{ data: Manga[]; error?: string }> {
  try {
    const records = await allPages<ApiManga>(path);
    return {
      data: records.map((item) => ({
        id: item.id,
        slug: item.slug,
        title: item.title,
        description: item.description?.trim() || undefined,
        cover: item.coverImage,
        author: item.author,
        status: item.status,
        comicType: normalizeComicType(item.comicType),
        rating: Number(item.rating),
        views: Number(item.views),
        year: item.releaseYear,
        updatedAt: item.updatedAt,
        genres: item.genres?.map((genre) => genre.name) ?? [],
      })),
    };
  } catch (error) {
    return {
      data: [],
      error:
        error instanceof Error
          ? error.message
          : "Không thể tải danh sách truyện.",
    };
  }
}

export async function loadChapters(
  mangaId: string,
  chapterId?: string,
): Promise<{ data: Chapter[]; error?: string }> {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(mangaId) || (chapterId !== undefined && !uuid.test(chapterId)))
    return { data: [], error: "Mã truyện không hợp lệ." };
  try {
    const records = await allPages<ApiChapter>(
      `/mangas/${encodeURIComponent(mangaId)}/chapters?status=published`,
    );
    // Fetch images only for the requested published chapter, not the entire series.
    let pages: string[] = [];
    if (chapterId && records.some((item) => item.id === chapterId)) {
      type ApiImage = { pageNumber: number; url: string };
      const result = await get<{ data: ApiImage[] } | ApiImage[]>(
        `/mangas/${encodeURIComponent(mangaId)}/chapters/${encodeURIComponent(chapterId)}/pages`,
      );
      const images = Array.isArray(result) ? result : result.data;
      pages = images.sort((a, b) => a.pageNumber - b.pageNumber).map((image) => image.url);
    }
    return {
      data: records
        .map((item) => ({ ...item, number: Number(item.number), pages: item.id === chapterId ? pages : [] }))
        .sort((a, b) => b.number - a.number),
    };
  } catch (error) {
    return {
      data: [],
      error:
        error instanceof Error
          ? error.message
          : "Không thể tải danh sách chương.",
    };
  }
}
