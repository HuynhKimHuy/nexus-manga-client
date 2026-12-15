import type { ReaderSettings } from "./types";

export const defaultReaderSettings: ReaderSettings = {
  mode: "book",
  direction: "rtl",
  display: "double",
  fit: "screen",
  animation: true,
  width: 760,
  theme: "dark",
  gap: false,
};

export function normalizeReaderSettings(value: unknown): ReaderSettings {
  const data =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  return {
    mode: data.mode === "scroll" ? "scroll" : "book",
    direction: data.direction === "ltr" ? "ltr" : "rtl",
    display: data.display === "single" ? "single" : "double",
    fit: data.fit === "width" || data.fit === "custom" ? data.fit : "screen",
    animation: data.animation !== false,
    width:
      typeof data.width === "number" && Number.isFinite(data.width)
        ? Math.min(1080, Math.max(480, data.width))
        : 760,
    theme:
      data.theme === "light" || data.theme === "black" ? data.theme : "dark",
    gap: data.gap === true,
  };
}

// Chapters contain paper pages, not hardcover boards. Unpaired last pages stand alone.
export function visibleBookPages(page: number, count: number, double: boolean) {
  const first = Math.max(1, Math.min(count, page));
  return {
    first,
    last: Math.min(count, first + (double ? 1 : 0)),
  };
}

// At most six source images (the engine may clone one during a turn): visible spread + two pages on either side.
export function bookImageWindow(first: number, last: number, count: number) {
  return { start: Math.max(0, first - 3), end: Math.min(count - 1, last + 1) };
}

// Intro banners must not determine the paper shape of later manga pages.
// For a mixed spread, fit the narrower page so portrait artwork stays readable.
export function bookPageRatio(ratios: readonly (number | undefined)[]) {
  const valid = ratios.filter((ratio): ratio is number =>
    ratio !== undefined && Number.isFinite(ratio) && ratio > 0,
  );
  return valid.length ? Math.min(...valid) : 764 / 1200;
}

export function pageArrow(key: string, direction: ReaderSettings["direction"]) {
  if (key !== "ArrowLeft" && key !== "ArrowRight") return 0;
  return key === (direction === "rtl" ? "ArrowLeft" : "ArrowRight") ? 1 : -1;
}
