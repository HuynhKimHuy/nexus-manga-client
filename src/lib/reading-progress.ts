import type { ReadingEntry } from "./types";

export function resumePage(
  entry: Pick<ReadingEntry, "page" | "progress"> | undefined,
  pageCount: number,
) {
  if (pageCount < 1) return 1;
  const page =
    Number.isInteger(entry?.page) && Number(entry?.page) > 0
      ? Number(entry?.page)
      : Math.ceil(((entry?.progress ?? 0) / 100) * pageCount);
  return Number.isFinite(page) ? Math.max(1, Math.min(pageCount, page)) : 1;
}

export function pageProgress(lastPage: number, pageCount: number) {
  if (pageCount < 1 || !Number.isFinite(lastPage)) return 0;
  return Math.max(0, Math.min(100, Math.round((lastPage / pageCount) * 100)));
}
