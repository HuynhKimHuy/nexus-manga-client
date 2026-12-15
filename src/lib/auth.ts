"use server";

import { cookies } from "next/headers";
import type { AuthResult, AuthUser } from "./auth-types";
import { apiBase } from "./api-base.mjs";

const refreshCookie = "nexus-manga:refresh";
const accessCookie = "nexus-manga:access";

async function saveAccess(token: string) {
  if (typeof token !== "string" || !token) throw new Error("Missing access token");
  (await cookies()).set(accessCookie, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/",
  });
}

async function request(path: string, body: object, token?: string) {
  return fetch(`${apiBase()}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Cookie: `refreshToken=${encodeURIComponent(token)}` } : {}),
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
}

async function saveRefresh(response: Response) {
  const raw = response.headers.getSetCookie().find((value) => value.startsWith("refreshToken="));
  const token = raw?.match(/^refreshToken=([^;]+)/)?.[1];
  if (!token) throw new Error("Missing refresh cookie");
  const expires = raw?.match(/Expires=([^;]+)/i)?.[1];
  const expiry = expires ? new Date(expires) : undefined;
  const maxAge = raw?.match(/(?:^|;)\s*Max-Age=(\d+)/i)?.[1];
  (await cookies()).set(refreshCookie, decodeURIComponent(token), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    ...(expiry && Number.isFinite(expiry.getTime()) ? { expires: expiry } : {}),
    ...(maxAge ? { maxAge: Number(maxAge) } : {}),
  });
}

export async function login(email: string, password: string): Promise<AuthResult> {
  if (typeof email !== "string" || typeof password !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.length > 255 || !password || password.length > 128) {
    return { user: null, error: "Vui lòng nhập email và mật khẩu hợp lệ." };
  }
  try {
    const response = await request("/auth/login", { email: email.trim().toLowerCase(), password });
    if (!response.ok) return {
      user: null,
      error: response.status === 401 ? "Email hoặc mật khẩu chưa đúng. Vui lòng thử lại."
        : response.status === 403 ? "Tài khoản hiện không thể đăng nhập."
        : response.status === 429 ? "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau."
        : "Không thể đăng nhập lúc này. Vui lòng thử lại.",
    };
    const result = await response.json();
    const data = result.data ?? result;
    if (typeof data.user?.id !== "string" || !data.user.id || typeof data.user?.email !== "string" || !data.user.email || typeof data.user?.role !== "string" || !data.user.role) throw new Error("Invalid user");
    if (typeof data.accessToken !== "string" || !data.accessToken) throw new Error("Missing access token");
    await saveRefresh(response);
    await saveAccess(data.accessToken);
    return { user: { id: data.user.id, email: data.user.email, role: data.user.role } };
  } catch {
    return { user: null, error: "Không thể kết nối máy chủ. Vui lòng thử lại." };
  }
}

export async function register(email: string, password: string): Promise<{ error?: string }> {
  if (typeof email !== "string" || typeof password !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.trim().length > 255 || password.length < 8 || password.length > 128) {
    return { error: "Vui lòng nhập email hợp lệ và mật khẩu từ 8 đến 128 ký tự." };
  }
  try {
    const response = await request("/users", { email: email.trim().toLowerCase(), password });
    if (!response.ok) return {
      error: response.status === 409 ? "Email này đã được sử dụng. Hãy đăng nhập hoặc dùng email khác."
        : response.status === 400 || response.status === 422 ? "Email hoặc mật khẩu chưa hợp lệ. Vui lòng kiểm tra lại."
        : response.status === 429 ? "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau."
        : "Không thể tạo tài khoản lúc này. Vui lòng thử lại.",
    };
    return {};
  } catch {
    return { error: "Không thể kết nối máy chủ. Vui lòng thử lại." };
  }
}

export async function restoreSession(): Promise<AuthResult> {
  const store = await cookies();
  const token = store.get(refreshCookie)?.value;
  if (!token) {
    store.delete(accessCookie);
    return { user: null };
  }
  try {
    const response = await request("/auth/refresh", {}, token);
    if (response.status === 401 || response.status === 403) {
      store.delete(refreshCookie);
      store.delete(accessCookie);
      return { user: null };
    }
    if (!response.ok) throw new Error("Refresh failed");
    const result = await response.json();
    const data = result.data ?? result;
    // Only use claims from the access token just issued by the backend.
    const claims = JSON.parse(Buffer.from(data.accessToken.split(".")[1], "base64url").toString());
    if (typeof claims.sub !== "string" || !claims.sub) throw new Error("Invalid subject");
    await saveRefresh(response);
    const userResponse = await fetch(`${apiBase()}/users/${encodeURIComponent(claims.sub)}`, {
      headers: { Authorization: `Bearer ${data.accessToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!userResponse.ok) throw new Error("User lookup failed");
    const userResult = await userResponse.json();
    const user: AuthUser & { status?: string } = userResult.data ?? userResult;
    if (typeof user?.id !== "string" || user.id.toLowerCase() !== claims.sub.toLowerCase() || typeof user.email !== "string" || !user.email || typeof user.role !== "string" || !user.role) throw new Error("Invalid user");
    if (user.status && user.status !== "ACTIVE") {
      store.delete(refreshCookie);
      store.delete(accessCookie);
      return { user: null, error: "Tài khoản hiện không thể truy cập." };
    }
    await saveAccess(data.accessToken);
    return { user: { id: user.id, email: user.email, role: user.role } };
  } catch {
    return { user: null, error: "Chưa thể kiểm tra phiên đăng nhập. Vui lòng thử lại." };
  }
}

export async function logout(): Promise<{ error?: string }> {
  const store = await cookies();
  const token = store.get(refreshCookie)?.value;
  try {
    if (token) {
      const response = await request("/auth/revoke-refresh-token", {}, token);
      if (!response.ok && response.status !== 401) throw new Error("Logout failed");
    }
    return {};
  } catch {
    return { error: "Đã đăng xuất trên trình duyệt này. Chưa thể thu hồi phiên trên máy chủ do lỗi kết nối." };
  } finally {
    // A failed remote revocation must never keep this browser signed in.
    store.delete(refreshCookie);
    store.delete(accessCookie);
  }
}
