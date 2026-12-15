export type ComicType = keyof typeof import("./comic-types.mjs").comicTypeLabels;
export interface ComicTypeOption { value: ComicType; label: string }

export type MangaStatus = "ongoing" | "completed" | "hiatus" | "cancelled";

export interface Manga {
  id: string;
  slug: string;
  title: string;
  alternateTitle?: string;
  cover: string | null;
  author: string | null;
  status: MangaStatus;
  comicType: ComicType;
  rating: number;
  views: number;
  year: number | null;
  updatedAt: string;
  genres: string[];
  description?: string;
  latestChapter?: number;
}

export interface Chapter {
  id: string;
  mangaId: string;
  number: number;
  title: string | null;
  updatedAt: string;
  pages: string[];
}

export interface ReadingEntry {
  mangaId: string;
  chapterId: string;
  number: number;
  progress: number;
  page?: number;
  mode?: "book" | "scroll";
  updatedAt: string;
}

export interface ReaderSettings {
  mode: "book" | "scroll";
  direction: "rtl" | "ltr";
  display: "single" | "double";
  animation: boolean;
  fit: "screen" | "width" | "custom";
  width: number;
  theme: "black" | "dark" | "light";
  gap: boolean;
}

export interface PersonalState {
  following: string[];
  completed: string[];
  history: ReadingEntry[];
  profile: { name: string; bio: string };
  settings: ReaderSettings;
}

export const statusLabels: Record<MangaStatus, string> = {
  ongoing: "Đang tiến hành",
  completed: "Đã hoàn thành",
  hiatus: "Tạm ngưng",
  cancelled: "Đã ngừng",
};

export const mangaHref = (manga: Pick<Manga, "id">) => `/manga/${manga.id}`;
export const chapterHref = (mangaId: string, chapterId: string) =>
  `/read/${mangaId}/${chapterId}`;

export function relativeTime(date: string) {
  const hours = Math.max(
    0,
    Math.floor((Date.now() - new Date(date).getTime()) / 3_600_000),
  );
  if (hours < 1) return "Vừa cập nhật";
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ngày trước`;
  return new Date(date).toLocaleDateString("vi-VN");
}

export function compactNumber(value: number) {
  return new Intl.NumberFormat("vi-VN", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}
