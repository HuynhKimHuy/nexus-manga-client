import "server-only";
import { apiBase } from "../api-base.mjs";

export class SessionError extends Error {
  readonly status: number;
  readonly reason: string;
  constructor(status: number, reason: string) {
    super(status === 401 ? "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." : status === 403 ? "Tài khoản không có quyền truy cập." : "Chưa thể kiểm tra phiên đăng nhập. Vui lòng thử lại.");
    this.status = status; this.reason = reason;
  }
}
export function authLog(requestId: string, endpoint: string, status: number, stage: string, reason: string) {
  console.info("[session]", { requestId, endpoint: endpoint.split("?")[0], status, stage, reason });
}
export async function tokenRequest(path: string, body: object, requestId: string, refresh?: string) {
  return fetch(`${apiBase()}${path}`, { method: "POST", cache: "no-store", redirect: "error",
    headers: { "Content-Type": "application/json", "X-Request-ID": requestId,
      ...(refresh ? { Cookie: `refreshToken=${encodeURIComponent(refresh)}` } : {}) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
}
export function accessClaims(token: string) {
  const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(claims.sub) || claims.tokenUse !== "access" || !Number.isSafeInteger(claims.iat) || claims.iat < 0 || claims.iat >= claims.exp || !Number.isSafeInteger(claims.exp) || claims.exp * 1000 <= Date.now()) throw new Error("Invalid access credential response");
  // Used only on responses from the trusted backend; the backend verifies JWTs on every protected request.
  return { userId: claims.sub as string, expires: new Date(claims.exp * 1000), refreshAt: new Date(claims.exp * 1000 - Math.min(30000, Math.max(0, (claims.exp - claims.iat) * 200))) };
}
export async function readCredentials(response: Response) {
  const result = await response.json();
  const data = result.data ?? result;
  if (typeof data.accessToken !== "string" || !data.accessToken) throw new Error("Invalid credential response");
  const raw = response.headers.getSetCookie().find(value => value.startsWith("refreshToken="));
  const token = raw?.match(/^refreshToken=([^;]+)/)?.[1];
  const expiry = raw?.match(/Expires=([^;]+)/i)?.[1];
  const expires = expiry ? new Date(expiry) : new Date(NaN);
  if (!token || !Number.isFinite(expires.getTime()) || expires.getTime() <= Date.now()) throw new Error("Invalid refresh credential response");
  return { access: data.accessToken as string, refresh: decodeURIComponent(token), expires, claims: accessClaims(data.accessToken), user: data.user };
}
