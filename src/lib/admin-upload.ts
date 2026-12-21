import type { AdminChapter, AdminFailure, AdminManga, AdminPage, AdminResult } from "./admin-types";

export type UploadOptions = { signal?: AbortSignal; onProgress?: (percent: number) => void };

export function readUploadResponse<T>(status: number, raw: string, headers: Headers): AdminResult<T> {
  let payload;
  try { payload = JSON.parse(raw); } catch { /* Edge errors often return HTML. */ }
  if (headers.get("x-nexus-upload") === "1" && payload && typeof payload === "object") {
    if (status >= 200 && status < 300 && payload.data) return { data: payload.data };
    if (typeof payload.error === "string") return { error: payload.error, status, code: payload.code, requestId: payload.requestId, uncertain: payload.uncertain === true };
  }
  const ray = headers.get("cf-ray") ?? undefined;
  const cloudflare = headers.get("cf-mitigated") === "challenge" || (ray && (status === 403 || status >= 500) && /cloudflare|cf-error|cf-chl-/i.test(raw));
  return {
    error: cloudflare ? `Cloudflare đã chặn hoặc không thể chuyển tiếp upload (HTTP ${status}).${ray ? ` Ray ID: ${ray}.` : ""} Cần kiểm tra Security Events.`
      : `Nhận phản hồi không xác định (HTTP ${status}). Cần kiểm tra kết quả upload trước khi gửi lại.`,
    status, code: cloudflare ? "CLOUDFLARE_ERROR" : "UPLOAD_INVALID_RESPONSE", requestId: ray,
    uncertain: !(cloudflare && status === 403),
  };
}

function send<T>(path: string, body: FormData, owner: string | undefined, options: UploadOptions = {}): Promise<AdminResult<T>> {
  if (!owner) return Promise.resolve({ error: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", status: 401 });
  if (options.signal?.aborted) return Promise.resolve({ error: "Đã hủy upload trước khi gửi.", code: "UPLOAD_CANCELLED", uncertain: false });
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const finish = (result: AdminResult<T>) => { options.signal?.removeEventListener("abort", abort); resolve(result); };
    xhr.open("POST", `/api/admin/uploads${path}`);
    xhr.setRequestHeader("X-Upload-Owner", owner);
    xhr.timeout = 200_000;
    xhr.upload.onprogress = (event) => { if (event.lengthComputable) options.onProgress?.(Math.round(event.loaded / event.total * 100)); };
    xhr.onload = () => finish(readUploadResponse<T>(xhr.status, xhr.responseText, new Headers(xhr.getAllResponseHeaders().trim().split(/[\r\n]+/).filter(Boolean).map((line) => {
      const separator = line.indexOf(":"); return [line.slice(0, separator), line.slice(separator + 1).trim()] as [string, string];
    }))));
    const interrupted = (code: string, error: string) => finish({ error, code, uncertain: true });
    xhr.onerror = () => interrupted("UPLOAD_NETWORK_ERROR", "Kết nối bị gián đoạn. Chưa xác nhận được kết quả upload.");
    xhr.ontimeout = () => interrupted("UPLOAD_TIMEOUT", "Máy chủ phản hồi quá lâu. Chưa xác nhận được kết quả upload.");
    xhr.onabort = () => interrupted("UPLOAD_CANCELLED", "Đã ngắt upload. Cần kiểm tra kết quả trên máy chủ trước khi gửi lại.");
    options.signal?.addEventListener("abort", abort, { once: true });
    // Same-origin XHR sends only the existing HttpOnly session cookie. No token reaches JS.
    xhr.send(body);
  });
}

function images(form: FormData, field: string, count: number, bytes: number) {
  const files = form.getAll(field).filter((value): value is File => typeof value !== "string" && value.size > 0);
  if (!files.length || files.length > count) throw new Error(`Chọn từ 1 đến ${count} ảnh.`);
  if (files.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > bytes)) throw new Error(`Ảnh phải là JPEG, PNG hoặc WebP, tối đa ${bytes / 1024 / 1024} MiB mỗi ảnh.`);
  if (files.reduce((sum, file) => sum + file.size, 0) > 80 * 1024 * 1024) throw new Error("Tổng dung lượng ảnh mỗi lần tải tối đa 80 MiB.");
  return files;
}
const invalid = (error: unknown): AdminFailure => ({ error: error instanceof Error ? error.message : "Dữ liệu upload không hợp lệ.", status: 400 });

export async function uploadAdminCover(mangaId: string, form: FormData, owner?: string, options?: UploadOptions): Promise<AdminResult<AdminManga>> {
  try {
    const payload = new FormData(); payload.set("coverImage", images(form, "coverImage", 1, 5 * 1024 * 1024)[0]);
    return send(`/mangas/${mangaId}/cover`, payload, owner, options);
  } catch (error) { return invalid(error); }
}

export async function uploadAdminChapter(mangaId: string, form: FormData, owner?: string, options?: UploadOptions): Promise<AdminResult<AdminChapter>> {
  try {
    const number = String(form.get("number") ?? "").trim();
    const title = String(form.get("title") ?? "").trim();
    if (!/^\d{1,6}(\.\d{1,2})?$/.test(number) || Number(number) <= 0 || title.length > 255) throw new Error("Số chương hoặc tiêu đề không hợp lệ.");
    const payload = new FormData(); payload.set("number", number); if (title) payload.set("title", title);
    const archive = form.get("archive");
    if (archive !== null) {
      if (typeof archive === "string" || !/\.cbz$/i.test(archive.name) || !archive.size || archive.size > 80 * 1024 * 1024 || form.getAll("images").length) throw new Error("Chọn một tệp CBZ tối đa 80 MiB, không gửi kèm ảnh rời.");
      payload.set("archive", archive);
    } else for (const file of images(form, "images", 100, 15 * 1024 * 1024)) payload.append("images", file);
    return send(`/mangas/${mangaId}/chapters${archive ? "/import" : ""}`, payload, owner, options);
  } catch (error) { return invalid(error); }
}

export async function uploadAdminPages(mangaId: string, chapterId: string, form: FormData, owner?: string, options?: UploadOptions): Promise<AdminResult<AdminPage[]>> {
  try {
    const startPage = Number(form.get("startPage"));
    if (!Number.isSafeInteger(startPage) || startPage < 1 || startPage > 2147483647) throw new Error("Số trang bắt đầu không hợp lệ.");
    const payload = new FormData(); payload.set("startPage", String(startPage));
    for (const file of images(form, "images", 100, 15 * 1024 * 1024)) payload.append("images", file);
    return send(`/mangas/${mangaId}/chapters/${chapterId}/pages`, payload, owner, options);
  } catch (error) { return invalid(error); }
}
