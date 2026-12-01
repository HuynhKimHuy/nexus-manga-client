"use server";

import type { Chapter, Manga, MangaStatus } from "./types";

interface ApiManga {
  id: string;
  slug: string;
  title: string;
  coverImage: string | null;
  author: string | null;
  status: MangaStatus;
  rating: string;
  views: string;
  releaseYear: number | null;
  updatedAt: string;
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
  const base = process.env.NEXUS_API_URL?.trim() || "http://localhost:3000";
  try {
    const response = await fetch(`${base.replace(/\/$/, "")}${path}`, {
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

export async function loadCatalog(): Promise<{
  data: Manga[];
  error?: string;
}> {
  try {
    const records = await allPages<ApiManga>("/mangas");
    return {
      data: records.map((item) => ({
        id: item.id,
        slug: item.slug,
        title: item.title,
        cover: item.coverImage,
        author: item.author,
        status: item.status,
        rating: Number(item.rating),
        views: Number(item.views),
        year: item.releaseYear,
        updatedAt: item.updatedAt,
        genres: [],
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
      const images = await get<{ pageNumber: number; url: string }[]>(
        `/mangas/${encodeURIComponent(mangaId)}/chapters/${encodeURIComponent(chapterId)}/pages`,
      );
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
