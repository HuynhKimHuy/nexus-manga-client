import { comicTypeLabels, isComicType, normalizeComicType } from "./comic-types.mjs";
/** @typedef {import("./types").ComicTypeOption} ComicTypeOption */

/** @param {ComicTypeOption[]} options @returns {ComicTypeOption[]} */
export function editableComicTypes(options) {
  return /** @type {ComicTypeOption[]} */ (Object.entries(comicTypeLabels).map(([value, label]) => ({
    value, label: options.find((option) => option.value === value)?.label ?? label,
  })));
}

/** @param {unknown} payload @returns {ComicTypeOption[]} */
export function parseComicTypes(payload) {
  const records = Array.isArray(payload) ? payload : /** @type {{ data?: unknown } | null} */ (payload)?.data;
  if (!Array.isArray(records) || !records.length) throw new Error("Danh sách loại truyện từ máy chủ chưa hợp lệ.");
  const seen = new Set();
  return records.map((record) => {
    const option = /** @type {Partial<ComicTypeOption> | null} */ (record);
    if (!option || !isComicType(option.value) || typeof option.label !== "string" || !option.label.trim() || seen.has(option.value)) {
      throw new Error("Danh sách loại truyện từ máy chủ chưa hợp lệ.");
    }
    seen.add(option.value);
    return { value: /** @type {ComicTypeOption["value"]} */ (option.value), label: option.label.trim() };
  });
}

/**
 * @template {{ comicType?: string; updatedAt: string }} T
 * @param {T[]} records
 * @param {ComicTypeOption[]} options
 */
export function groupComicsByType(records, options) {
  return options.map((option) => ({
    ...option,
    mangas: records.filter((record) => normalizeComicType(record.comicType) === option.value)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  }));
}
