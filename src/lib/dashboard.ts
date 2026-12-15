import type { Manga } from "./types";

const finite = (value: number) => Number.isFinite(value) ? Math.max(0, value) : 0;

export function dashboardStats(mangas: Manga[]) {
  const rated = mangas.filter((manga) => finite(manga.rating) > 0);
  return {
    total: mangas.length,
    views: mangas.reduce((sum, manga) => sum + finite(manga.views), 0),
    rating: rated.length ? rated.reduce((sum, manga) => sum + finite(manga.rating), 0) / rated.length : null,
    rated: rated.length,
    genres: new Set(mangas.flatMap((manga) => manga.genres)).size,
    statuses: {
      ongoing: mangas.filter((manga) => manga.status === "ongoing").length,
      completed: mangas.filter((manga) => manga.status === "completed").length,
      hiatus: mangas.filter((manga) => manga.status === "hiatus").length,
      cancelled: mangas.filter((manga) => manga.status === "cancelled").length,
    },
    top: [...mangas].filter((manga) => finite(manga.views) > 0).sort((a, b) => b.views - a.views).slice(0, 5),
  };
}
