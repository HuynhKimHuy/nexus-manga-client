"use server";

import { cookies } from "next/headers";
import { isComicType } from "./comic-types.mjs";
import { apiBase } from "./api-base.mjs";
import { restoreSession } from "./auth";
import type { AdminChapter, AdminGenre, AdminManga, AdminPage, AdminResult, AdminUser, AdminUserDetail, AdminUserDirectory, AdminUserProfile } from "./admin-types";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function id(value: string) {
  if (typeof value !== "string" || !uuid.test(value)) throw new Error("Mã dữ liệu không hợp lệ.");
  return value;
}

async function credentials(forceRefresh = false) {
  // Verify the current access credential with the backend before trusting role.
  // A decoded browser JWT alone is never proof of the current account or role.
  const session = await restoreSession(forceRefresh);
  if (session.error) throw new AdminApiError(session.error, session.status ?? 503);
  if (!session.user) throw new AdminApiError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", session.status ?? 401);
  if (session.user.role?.toUpperCase() !== "ADMIN") throw new AdminApiError("Chỉ quản trị viên được thực hiện thao tác này.", 403);
  const token = (await cookies()).get("nexus-manga:access")?.value;
  if (!token) throw new Error("Phiên đăng nhập không hợp lệ.");
  return token;
}

class AdminApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly requestId?: string;
  readonly uncertain: boolean;
  constructor(message: string, status: number, code?: string, requestId?: string, uncertain = false) {
    super(message); this.status = status; this.code = code; this.requestId = requestId; this.uncertain = uncertain;
  }
}

type AdminCredential = { token: string; refreshing?: Promise<string> };

async function request<T>(credential: AdminCredential, path: string, method = "GET", body?: object | FormData, withMeta = false, retried = false): Promise<T> {
  const token = credential.token;
  const multipart = body instanceof FormData;
  const started = Date.now();
  let response: Response;
  try {
    response = await fetch(`${apiBase()}${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, ...(!multipart && body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: multipart ? body : JSON.stringify(body) } : {}),
      cache: "no-store", signal: AbortSignal.timeout(multipart ? 180_000 : 15_000),
    });
  } catch (error) {
    console.error("[admin-api] request failed", { method, path: path.split("?")[0], durationMs: Date.now() - started, reason: error instanceof Error && ["TimeoutError", "AbortError", "TypeError"].includes(error.name) ? error.name : "NetworkError" });
    throw error;
  }
  if (response.status === 401 && !retried) {
    console.warn("[admin-api] refreshing rejected credential", { method, path: path.split("?")[0], status: 401 });
    // Retry only an explicit authentication rejection, never an ambiguous POST.
    if (credential.token === token) {
      credential.refreshing ??= credentials(true).then((fresh) => { credential.token = fresh; return fresh; });
      await credential.refreshing;
    }
    return request<T>(credential, path, method, body, withMeta, true);
  }
  if (!response.ok) {
    const messages: Record<number, string> = {
      400: "Dữ liệu chưa hợp lệ. Kiểm tra các trường và định dạng ảnh.",
      401: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
      403: "Tài khoản không có quyền quản trị hoặc đã bị khóa.",
      404: "Dữ liệu không còn tồn tại. Hãy tải lại danh sách.",
      409: "Dữ liệu bị trùng hoặc đang được sử dụng. Kiểm tra slug và số chương.",
      413: "Tệp tải lên vượt quá dung lượng cho phép.",
      415: "Định dạng tệp không được hỗ trợ. Chọn ảnh JPEG, PNG, WebP hoặc CBZ hợp lệ.",
      429: "Quá nhiều yêu cầu. Vui lòng thử lại sau.",
    };
    const payload = await response.json().catch(() => null);
    const code = typeof payload?.error?.code === "string" && /^[A-Z0-9_]{1,100}$/.test(payload.error.code) ? payload.error.code : undefined;
    const rawId = payload?.requestId ?? response.headers.get("x-request-id");
    const requestId = typeof rawId === "string" && /^[\w-]{1,128}$/.test(rawId) ? rawId : undefined;
    const detail = response.status < 500 ? payload?.error?.message ?? payload?.message : undefined;
    const details = typeof detail === "string" ? detail.slice(0, 1000) : Array.isArray(detail) ? detail.filter((item: unknown) => typeof item === "string").join("; ").slice(0, 1000) : "";
    const fieldDetails = response.status < 500 && Array.isArray(payload?.error?.details)
      ? payload.error.details.filter((item: { field?: unknown; message?: unknown }) => typeof item?.field === "string" && typeof item?.message === "string").slice(0, 15).map((item: { field: string; message: string }) => `${item.field}: ${item.message}`).join("; ").slice(0, 1500) : "";
    const fallback = messages[response.status] ?? `Máy chủ trả về lỗi ${response.status}. Vui lòng thử lại.`;
    const explanation = [details, fieldDetails].filter(Boolean).join("\n");
    console.error("[admin-api] request rejected", { method, path: path.split("?")[0], status: response.status, code, requestId, durationMs: Date.now() - started });
    throw new AdminApiError(explanation ? `${fallback} ${explanation}` : fallback, response.status, code, requestId, method !== "GET" && response.status >= 500);
  }
  if (response.status === 204) return null as T;
  const result = await response.json();
  if (withMeta) return result;
  return result.data ?? result;
}

async function result<T>(work: (token: AdminCredential) => Promise<T>): Promise<AdminResult<T>> {
  try { return { data: await work({ token: await credentials() }) }; }
  catch (error) {
    if (error instanceof AdminApiError) return { error: error.message, status: error.status, ...(error.code ? { code: error.code } : {}), ...(error.requestId ? { requestId: error.requestId } : {}), uncertain: error.uncertain };
    const timedOut = error instanceof Error && ["TimeoutError", "AbortError"].includes(error.name);
    const uncertain = timedOut || error instanceof TypeError || error instanceof SyntaxError;
    return { error: timedOut ? "Máy chủ phản hồi quá lâu. Chưa xác nhận được kết quả upload." : error instanceof TypeError ? "Kết nối máy chủ bị gián đoạn. Chưa xác nhận được kết quả upload." : error instanceof SyntaxError ? "Máy chủ trả về phản hồi không hợp lệ. Cần kiểm tra lại kết quả." : error instanceof Error ? error.message : "Thao tác thất bại. Vui lòng thử lại.", ...(uncertain ? { uncertain: true } : {}) };
  }
}

function text(form: FormData, key: string, max = Number.POSITIVE_INFINITY, required = false) {
  const value = form.get(key);
  if (value !== null && typeof value !== "string") throw new Error("Dữ liệu không hợp lệ.");
  const clean = (value ?? "").trim();
  if ((required && !clean) || clean.length > max) throw new Error(`Trường ${key} chưa hợp lệ (tối đa ${max} ký tự).`);
  return clean;
}
function slug(form: FormData, max: number) {
  const value = text(form, "slug", max, true);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) throw new Error("Slug chỉ gồm chữ thường, số và dấu gạch nối.");
  return value;
}
function images(form: FormData, field: string, maxCount: number, maxBytes: number) {
  const files = form.getAll(field).filter((value): value is File => typeof value !== "string" && value.size > 0);
  if (!files.length || files.length > maxCount) throw new Error(`Chọn từ 1 đến ${maxCount} ảnh.`);
  if (files.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > maxBytes)) throw new Error(`Ảnh phải là JPEG, PNG hoặc WebP, tối đa ${maxBytes / 1024 / 1024} MiB mỗi ảnh.`);
  if (files.reduce((sum, file) => sum + file.size, 0) > 80 * 1024 * 1024) throw new Error("Tổng dung lượng ảnh mỗi lần tải tối đa 80 MiB.");
  return files;
}

export async function loadAdminCatalog(): Promise<AdminResult<{ mangas: AdminManga[]; genres: AdminGenre[] }>> {
  return result(async (token) => {
    const mangas: AdminManga[] = [];
    for (let page = 1, totalPages = 1; page <= totalPages; page++) {
      const payload = await request<{ data: AdminManga[]; meta: { totalPages: number } }>(token, `/mangas?limit=50&page=${page}`, "GET", undefined, true);
      mangas.push(...payload.data); totalPages = payload.meta.totalPages;
    }
    return { mangas, genres: await request<AdminGenre[]>(token, "/genres") };
  });
}

export async function loadAdminUsers(page = 1, search = ""): Promise<AdminResult<AdminUserDirectory>> {
  return result(async (token) => {
    if (!Number.isSafeInteger(page) || page < 1 || page > 1_000_000 || typeof search !== "string" || search.length > 255) throw new Error("Bộ lọc tài khoản không hợp lệ.");
    const params = new URLSearchParams({ page: String(page), limit: "20" });
    if (search.trim()) params.set("search", search.trim());
    const response = await request<{ data: AdminUser[]; meta: AdminUserDirectory["meta"] }>(token, `/users?${params}`, "GET", undefined, true);
    return { users: response.data, meta: response.meta };
  });
}

export async function loadAdminUser(userId: string): Promise<AdminResult<AdminUserDetail>> {
  return result(async (token) => {
    const userPath = `/users/${id(userId)}`;
    const [account, profile] = await Promise.allSettled([
      request<AdminUser>(token, userPath),
      request<AdminUserProfile>(token, `${userPath}/profile`),
    ]);
    if (account.status === "rejected") throw account.reason;
    return {
      account: account.value,
      profile: profile.status === "fulfilled" ? profile.value : null,
      profileUnavailable: profile.status === "rejected",
    };
  });
}

export async function saveAdminComicType(mangaId: string, comicType: string): Promise<AdminResult<AdminManga>> {
  return result(async (token) => {
    if (!isComicType(comicType)) throw new Error("Loại truyện không hợp lệ.");
    return request<AdminManga>(token, `/mangas/${id(mangaId)}`, "PATCH", { comicType });
  });
}

export async function saveAdminManga(mangaId: string | null, form: FormData): Promise<AdminResult<AdminManga>> {
  let warning: string | undefined;
  const saved = await result(async (token) => {
    const title = text(form, "title", 255, true);
    const status = text(form, "status", 20, true);
    if (!["ongoing", "completed", "hiatus", "cancelled"].includes(status)) throw new Error("Trạng thái truyện không hợp lệ.");
    const comicType = form.has("comicType") ? text(form, "comicType", 30, true) : undefined;
    if (comicType !== undefined && !isComicType(comicType)) throw new Error("Loại truyện không hợp lệ.");
    const year = text(form, "releaseYear", 8);
    if (year && (!Number.isSafeInteger(Number(year)) || Number(year) < 1)) throw new Error("Năm phát hành phải là số nguyên dương.");
    const coverImage = text(form, "coverImage", 500);
    if (coverImage && !/^https?:\/\//i.test(coverImage)) throw new Error("URL ảnh bìa phải bắt đầu bằng http:// hoặc https://.");
    const selectedCover = form.get("coverFile");
    const coverFile = selectedCover !== null && typeof selectedCover !== "string" && selectedCover.size > 0
      ? images(form, "coverFile", 1, 5 * 1024 * 1024)[0] : undefined;
    if (coverFile && (mangaId || coverImage)) throw new Error("Chỉ chọn một nguồn ảnh bìa khi tạo truyện.");
    const genreIds = form.getAll("genreIds").map((value) => id(String(value)));
    const manga = await request<AdminManga>(token, mangaId ? `/mangas/${id(mangaId)}` : "/mangas", mangaId ? "PATCH" : "POST", {
      title, slug: slug(form, 255), status, author: text(form, "author", 150), artist: text(form, "artist", 150),
      description: text(form, "description"),
      ...(comicType !== undefined ? { comicType } : {}),
      isFeatured: form.get("isFeatured") === "on", genreIds,
      ...(year ? { releaseYear: Number(year) } : {}), ...(coverImage ? { coverImage } : {}),
    });
    if (!coverFile) return manga;
    const payload = new FormData(); payload.set("coverImage", coverFile);
    try { return await request<AdminManga>(token, `/mangas/${id(manga.id)}/cover`, "POST", payload); }
    catch {
      warning = "Truyện đã được tạo nhưng chưa tải được ảnh bìa. Hãy chọn lại ảnh ở phần Cập nhật ảnh bìa bên trên.";
      return manga;
    }
  });
  return saved.data && warning ? { ...saved, warning } : saved;
}

export async function uploadAdminCover(mangaId: string, form: FormData): Promise<AdminResult<AdminManga>> {
  return result(async (token) => {
    const coverUrl = text(form, "coverUrl", 500);
    if (coverUrl) {
      let url: URL;
      try { url = new URL(coverUrl); } catch { throw new Error("URL ảnh bìa không hợp lệ."); }
      if (!["http:", "https:"].includes(url.protocol)) throw new Error("Ảnh bìa phải dùng URL http:// hoặc https://.");
      return request(token, `/mangas/${id(mangaId)}`, "PATCH", { coverImage: coverUrl });
    }
    const payload = new FormData(); payload.append("coverImage", images(form, "coverImage", 1, 5 * 1024 * 1024)[0]);
    return request(token, `/mangas/${id(mangaId)}/cover`, "POST", payload);
  });
}

export async function saveAdminGenre(genreId: string | null, form: FormData): Promise<AdminResult<AdminGenre>> {
  return result((token) => request(token, genreId ? `/genres/${id(genreId)}` : "/genres", genreId ? "PATCH" : "POST", {
    name: text(form, "name", 100, true), slug: slug(form, 100), description: text(form, "description", 5000) || null,
  }));
}

export async function loadAdminChapters(mangaId: string): Promise<AdminResult<AdminChapter[]>> {
  return result(async (token) => {
    const chapters: AdminChapter[] = [];
    for (let page = 1, totalPages = 1; page <= totalPages; page++) {
      const payload = await request<{ data: AdminChapter[]; meta: { totalPages: number } }>(token, `/mangas/${id(mangaId)}/chapters?limit=50&page=${page}`, "GET", undefined, true);
      chapters.push(...payload.data); totalPages = payload.meta.totalPages;
    }
    return chapters.sort((a, b) => Number(a.number) - Number(b.number));
  });
}

export async function saveAdminChapter(mangaId: string, chapterId: string | null, form: FormData): Promise<AdminResult<AdminChapter>> {
  return result(async (token) => {
    const number = text(form, "number", 9, true);
    if (!/^\d{1,6}(\.\d{1,2})?$/.test(number) || Number(number) <= 0) throw new Error("Số chương phải lớn hơn 0, tối đa 6 chữ số và 2 số thập phân.");
    const title = text(form, "title", 255);
    const path = `/mangas/${id(mangaId)}/chapters`;
    if (chapterId) {
      const status = text(form, "status", 20, true);
      if (!["draft", "published"].includes(status)) throw new Error("Trạng thái chương không hợp lệ.");
      return request(token, `${path}/${id(chapterId)}`, "PATCH", { number, title: title || null, status });
    }
    const payload = new FormData(); payload.set("number", number); if (title) payload.set("title", title);
    const archive = form.get("archive");
    if (archive !== null) {
      if (typeof archive === "string" || !/\.cbz$/i.test(archive.name) || !archive.size || archive.size > 80 * 1024 * 1024 || form.getAll("images").length) throw new Error("Chọn một tệp CBZ tối đa 80 MiB, không gửi kèm ảnh rời.");
      payload.set("archive", archive);
      return request(token, `${path}/import`, "POST", payload);
    }
    for (const image of images(form, "images", 100, 15 * 1024 * 1024)) payload.append("images", image);
    return request(token, path, "POST", payload);
  });
}

export async function loadAdminPages(mangaId: string, chapterId: string): Promise<AdminResult<AdminPage[]>> {
  return result((token) => request(token, `/mangas/${id(mangaId)}/chapters/${id(chapterId)}/pages`));
}

export async function uploadAdminPages(mangaId: string, chapterId: string, form: FormData): Promise<AdminResult<AdminPage[]>> {
  return result((token) => {
    const startPage = Number(text(form, "startPage", 10, true));
    if (!Number.isSafeInteger(startPage) || startPage < 1 || startPage > 2147483647) throw new Error("Số trang bắt đầu không hợp lệ.");
    const payload = new FormData(); payload.set("startPage", String(startPage));
    for (const image of images(form, "images", 100, 15 * 1024 * 1024)) payload.append("images", image);
    return request(token, `/mangas/${id(mangaId)}/chapters/${id(chapterId)}/pages`, "POST", payload);
  });
}

export async function deleteAdminRecord(kind: "manga" | "genre" | "chapter", recordId: string, mangaId?: string): Promise<AdminResult<null>> {
  return result((token) => {
    const record = id(recordId);
    const path = kind === "manga" ? `/mangas/${record}` : kind === "genre" ? `/genres/${record}` : kind === "chapter" ? `/mangas/${id(mangaId ?? "")}/chapters/${record}` : null;
    if (!path) throw new Error("Loại dữ liệu không hợp lệ.");
    return request(token, path, "DELETE");
  });
}
