import type { AdminChapter, AdminFailure, AdminResult } from "./admin-types";

export type UploadState = "ready" | "uploading" | "success" | "exists" | "failed" | "uncertain";
export interface UploadEntry {
  state: UploadState;
  message?: string;
  chapterId?: string;
  published?: boolean;
  requestId?: string;
  code?: string;
  status?: number;
}
export type UploadEntries = Record<string, UploadEntry>;
type ChapterSource = { number: string };

export function uploadCounts(entries: UploadEntries, numbers: string[]) {
  const counts = { ready: 0, uploading: 0, success: 0, exists: 0, failed: 0, uncertain: 0 };
  numbers.forEach((number) => { counts[entries[number]?.state ?? "ready"]++; });
  return counts;
}

function failure(error: AdminFailure): UploadEntry {
  return { state: error.uncertain ? "uncertain" : "failed", message: error.error, ...(error.code ? { code: error.code } : {}), ...(error.requestId ? { requestId: error.requestId } : {}), ...(error.status ? { status: error.status } : {}) };
}
function found(chapter: AdminChapter): UploadEntry {
  return { state: "exists", chapterId: chapter.id, published: chapter.status === "published", message: chapter.status === "published" ? "Đã có trên máy chủ; không tải trùng." : "Đã có bản nháp trên máy chủ; không tải trùng." };
}

export async function runUploadQueue<T extends ChapterSource>({ chapters, entries, loadExisting, upload, update, shouldStop }: {
  chapters: T[];
  entries: UploadEntries;
  loadExisting: () => Promise<AdminResult<AdminChapter[]>>;
  upload: (chapter: T) => Promise<AdminResult<AdminChapter>>;
  update: (entries: UploadEntries) => void;
  shouldStop: () => boolean;
}) {
  const next = { ...entries };
  const existing = await loadExisting();
  if (existing.error || !existing.data) return { entries: next, error: existing.error || "Không thể kiểm tra chương đã có. Chưa gửi chương nào.", stopped: false };
  const numbers = new Map(existing.data.map((chapter) => [String(Number(chapter.number)), chapter]));
  for (const chapter of chapters) {
    if (shouldStop()) break;
    const previous = next[chapter.number];
    if (previous?.state === "success" || previous?.state === "exists") continue;
    const onServer = numbers.get(chapter.number);
    if (onServer) { next[chapter.number] = found(onServer); update({ ...next }); continue; }
    // An uncertain POST is checked separately before the user retries it.
    if (previous?.state === "uncertain") continue;
    next[chapter.number] = { state: "uploading", message: "Đang gửi tệp và chờ máy chủ xử lý…" }; update({ ...next });
    let response: AdminResult<AdminChapter>;
    try { response = await upload(chapter); }
    catch { response = { error: "Kết nối bị gián đoạn; chưa xác nhận được kết quả.", uncertain: true }; }
    const httpStatus = response.error ? response.status : undefined;
    if (response.data) {
      next[chapter.number] = { state: "success", chapterId: response.data.id, published: response.data.status === "published", message: response.data.status === "published" ? "Tải lên thành công và đã xuất bản." : "Tải lên thành công; chương đang ở bản nháp." };
      numbers.set(chapter.number, response.data);
    } else {
      next[chapter.number] = failure(response.error ? response : { error: "Máy chủ chưa xác nhận kết quả.", uncertain: true });
      if (next[chapter.number].state === "uncertain" || httpStatus === 409) {
        try {
          const checked = await loadExisting();
          const saved = checked.data?.find((item) => String(Number(item.number)) === chapter.number);
          if (saved) { next[chapter.number] = found(saved); numbers.set(chapter.number, saved); }
        } catch { /* Preserve the uncertain result when verification is unavailable. */ }
      }
    }
    update({ ...next });
    if (next[chapter.number].state === "uncertain" || [401, 403, 429].includes(httpStatus ?? 0)) break;
  }
  return { entries: next, stopped: shouldStop() };
}

export async function reconcileUploads(entries: UploadEntries, loadExisting: () => Promise<AdminResult<AdminChapter[]>>) {
  const existing = await loadExisting();
  if (existing.error || !existing.data) return { entries, error: existing.error || "Chưa kiểm tra được kết quả trên máy chủ." };
  const next = { ...entries };
  for (const [number, entry] of Object.entries(next)) {
    if (entry.state !== "uncertain") continue;
    const saved = existing.data.find((chapter) => String(Number(chapter.number)) === number);
    next[number] = saved ? found(saved) : { ...entry, state: "failed", message: `${entry.message || "Chưa xác nhận kết quả."} Kiểm tra lại chưa thấy chương trên máy chủ. Có thể thử tải lại; chương trùng sẽ được bỏ qua.` };
  }
  return { entries: next };
}
