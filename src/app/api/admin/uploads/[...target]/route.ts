import { randomUUID } from "node:crypto";
import { assertSameOrigin, currentSessionId, sessions } from "../../../../../lib/session/request-session.ts";
import { authenticatedFetch, authenticatedUser } from "../../../../../lib/session/authenticated-fetch.ts";
import { SessionError } from "../../../../../lib/session/token.service.ts";
import type { AdminFailure } from "../../../../../lib/admin-types";

const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const endpoint = new RegExp(`^mangas/${uuid}/(?:cover|chapters(?:/import|/${uuid}/pages)?)$`, "i");

export async function POST(request: Request, context: { params: Promise<{ target: string[] }> }) {
  let requestId: string = randomUUID();
  const headers = { "Cache-Control": "no-store", "X-Nexus-Upload": "1", "X-Request-ID": requestId };
  const fail = (status: number, error: string, code: string, uncertain = false) =>
    Response.json({ error, code, status, requestId, uncertain } satisfies AdminFailure, { status, headers });
  let forwarded = false;
  let tooLarge = false;
  try {
    await assertSameOrigin();
    const session = { id: await currentSessionId(), service: sessions() };
    const user = await authenticatedUser(session);
    if (user.role.toUpperCase() !== "ADMIN") return fail(403, "Chỉ quản trị viên được upload.", "ADMIN_REQUIRED");
    // Required even for covers: another tab may have switched the session cookie.
    if (request.headers.get("x-upload-owner") !== user.id) return fail(401, "Tài khoản đã thay đổi. Hãy đăng nhập lại tài khoản đã mở lượt upload.", "UPLOAD_ACCOUNT_CHANGED");
    const path = (await context.params).target.join("/");
    if (!endpoint.test(path)) return fail(404, "Đường dẫn upload không hợp lệ.", "INVALID_UPLOAD_PATH");
    const contentType = request.headers.get("content-type") ?? "";
    if (!/^multipart\/form-data;\s*boundary=(?:"[^"\r\n]{1,200}"|[^\s;\r\n]{1,200})$/i.test(contentType) || !request.body) return fail(415, "Upload cần multipart/form-data.", "MULTIPART_REQUIRED");
    // Allow multipart overhead without keeping a second full copy of the files.
    // Nest owns field, count, per-file, magic-byte and resource relationship checks.
    const limit = (path.endsWith("/cover") ? 5 : 80) * 1024 * 1024 + 128 * 1024;
    const length = request.headers.get("content-length");
    if (length && (!/^\d+$/.test(length) || Number(length) > limit)) return fail(413, "Tệp tải lên vượt quá dung lượng cho phép.", "UPLOAD_TOO_LARGE");
    let bytes = 0;
    const body = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        bytes += chunk.byteLength;
        if (bytes > limit) { tooLarge = true; throw new Error("UploadTooLarge"); }
        controller.enqueue(chunk);
      },
    }));
    forwarded = true;
    // A stream is single-use. authenticatedFetch refreshes before sending but never replays it.
    const response = await authenticatedFetch(session, `/${path}`, {
      method: "POST", body, headers: { "Content-Type": contentType }, signal: request.signal,
    });
    const payload = await response.json().catch(() => null);
    const backendId = payload?.requestId ?? response.headers.get("x-request-id");
    if (typeof backendId === "string" && /^[\w-]{1,128}$/.test(backendId)) {
      requestId = backendId; headers["X-Request-ID"] = backendId;
    }
    if (!response.ok) {
      const code = typeof payload?.error?.code === "string" && /^[A-Z0-9_]{1,100}$/.test(payload.error.code) ? payload.error.code : "UPLOAD_REJECTED";
      const messages: Record<number, string> = {
        400: "Dữ liệu hoặc tệp upload không hợp lệ.", 401: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
        403: "Tài khoản không có quyền upload.", 404: "Truyện hoặc chương không còn tồn tại.",
        409: "Dữ liệu bị trùng hoặc trạng thái chương không cho phép upload. Kiểm tra kết quả trước khi tải lại.", 413: "Tệp tải lên vượt quá dung lượng cho phép.",
        415: "Định dạng tệp không được hỗ trợ.", 429: "Quá nhiều yêu cầu. Vui lòng thử lại sau.",
      };
      const detail = response.status < 500 ? payload?.error?.message ?? payload?.message : undefined;
      const fieldDetails = response.status < 500 && Array.isArray(payload?.error?.details)
        ? payload.error.details.filter((item: { field?: unknown; message?: unknown }) => typeof item?.field === "string" && typeof item?.message === "string").slice(0, 15).map((item: { field: string; message: string }) => `${item.field}: ${item.message}`).join("; ").slice(0, 1500) : "";
      const details = typeof detail === "string" ? detail.slice(0, 1000) : Array.isArray(detail) ? detail.filter((item: unknown) => typeof item === "string").join("; ").slice(0, 1000) : "";
      const explanation = [details, fieldDetails].filter(Boolean).join("\n");
      return fail(response.status, (messages[response.status] ?? "Máy chủ gặp lỗi. Cần kiểm tra kết quả upload.") + (explanation ? ` ${explanation}` : ""), code,
        response.status >= 500 || !payload || (response.status === 401 && code !== "UNAUTHORIZED"));
    }
    const result = payload?.data ?? payload;
    const data = path.endsWith("/pages") && Array.isArray(result?.pages) ? result.pages : result;
    if (!data || typeof data !== "object") return fail(502, "Phản hồi upload không hợp lệ. Cần kiểm tra kết quả.", "INVALID_UPLOAD_RESPONSE", true);
    // Never forward backend cookies, authentication headers or raw gateway HTML.
    return Response.json({ data }, { headers });
  } catch (error) {
    if (error instanceof SessionError) return fail(error.status, error.message, error.reason, forwarded);
    const timeout = error instanceof Error && error.name === "TimeoutError";
    console.error("[upload] failed", { requestId, forwarded, reason: tooLarge ? "UploadTooLarge" : timeout ? "Timeout" : "ConnectionInterrupted" });
    return fail(tooLarge ? 413 : timeout ? 504 : 502,
      tooLarge ? "Tệp tải lên vượt quá dung lượng cho phép." : "Kết nối bị gián đoạn. Cần kiểm tra kết quả upload trước khi gửi lại.",
      tooLarge ? "UPLOAD_TOO_LARGE" : timeout ? "UPLOAD_TIMEOUT" : "UPLOAD_CONNECTION_FAILED", forwarded);
  }
}
