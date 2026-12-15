export const comicTypeLabels = {
  manga: "Manga",
  manhwa: "Manhwa",
  manhua: "Manhua",
  comic: "Comic phương Tây",
  vietnamese: "Truyện Việt",
  other: "Khác",
  unknown: "Chưa phân loại",
};

/** @param {unknown} value */
export function isComicType(value) {
  return typeof value === "string" && Object.hasOwn(comicTypeLabels, value);
}

/** @param {unknown} value @returns {keyof typeof comicTypeLabels} */
export function normalizeComicType(value) {
  return isComicType(value) ? /** @type {keyof typeof comicTypeLabels} */ (value) : "unknown";
}
