import { isComicType, normalizeComicType } from "./comic-types.mjs";
import { statusLabels } from "./types.ts";
import type { AdminManga } from "./admin-types";

export interface AdminMangaFilters {
  comicType: string;
  statuses: string[];
  genres: string[];
}

export function adminMangaQuery(filters: AdminMangaFilters) {
  if (!filters || (filters.comicType !== "" && !isComicType(filters.comicType)) ||
    !Array.isArray(filters.statuses) || filters.statuses.some((value) => !Object.hasOwn(statusLabels, value)) ||
    !Array.isArray(filters.genres) || filters.genres.some((value) => typeof value !== "string" || value.length > 100 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value))) {
    throw new Error("Bộ lọc truyện không hợp lệ.");
  }
  const query = new URLSearchParams();
  if (filters.comicType) query.set("comicType", filters.comicType);
  if (filters.statuses.length === 1) query.set("status", filters.statuses[0]);
  if (filters.genres.length) query.set("genre", filters.genres[0]);
  return query;
}

export function filterAdminMangas(records: AdminManga[], filters: AdminMangaFilters, search: string, sort: string) {
  const query = search.trim().toLocaleLowerCase("vi");
  const matches = records.filter((manga) =>
    (!filters.comicType || normalizeComicType(manga.comicType) === filters.comicType) &&
    (!filters.statuses.length || filters.statuses.includes(manga.status)) &&
    filters.genres.every((slug) => manga.genres.some((genre) => genre.slug === slug)) &&
    (!query || [manga.title, manga.author].some((value) => value?.toLocaleLowerCase("vi").includes(query))));
  if (sort === "title-asc" || sort === "title-desc") {
    matches.sort((a, b) => (sort === "title-desc" ? -1 : 1) * a.title.localeCompare(b.title, "vi"));
  }
  return matches;
}
