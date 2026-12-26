"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import type { AuthResult } from "./auth-types";
import { sessionCookie } from "./session/session.service.ts";
import { SessionError, authLog, tokenRequest } from "./session/token.service.ts";
import { assertSameOrigin, clearCookies, clearLegacyCookies, currentSessionId, saveSessionCookie, sessions } from "./session/request-session.ts";
import { authenticatedUser } from "./session/authenticated-fetch.ts";

export async function login(email: string, password: string): Promise<AuthResult> {
  const requestId = randomUUID();
  try {
    await assertSameOrigin();
    if (typeof email !== "string" || typeof password !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.length > 255 || !password || password.length > 128) return { user: null, error: "Vui lòng nhập email và mật khẩu hợp lệ." };
    const response = await tokenRequest("/auth/login", { email: email.trim().toLowerCase(), password }, requestId);
    if (!response.ok) return { user: null, status: response.status, error: response.status === 401 ? "Email hoặc mật khẩu chưa đúng. Vui lòng thử lại." : response.status === 429 ? "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau." : "Không thể đăng nhập lúc này. Vui lòng thử lại." };
    const service = sessions();
    const created = await service.create(response, requestId);
    const previous = (await cookies()).get(sessionCookie)?.value;
    if (previous) await service.logout(previous, requestId).catch(() => {});
    await saveSessionCookie(created.id, created.expires);
    authLog(requestId, "/auth/login", 200, "login", "SessionCreated");
    return { user: created.user };
  } catch (error) {
    authLog(requestId, "/auth/login", error instanceof SessionError ? error.status : 503, "login", error instanceof SessionError ? error.reason : "LoginUnavailable");
    return { user: null, status: error instanceof SessionError ? error.status : 503, error: "Không thể đăng nhập lúc này. Vui lòng thử lại." };
  }
}

export async function register(email: string, password: string): Promise<{ error?: string }> {
  await assertSameOrigin();
  if (typeof email !== "string" || typeof password !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.trim().length > 255 || password.length < 8 || password.length > 128) {
    return { error: "Vui lòng nhập email hợp lệ và mật khẩu từ 8 đến 128 ký tự." };
  }
  try {
    const response = await tokenRequest("/users", { email: email.trim().toLowerCase(), password }, randomUUID());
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
  try {
    await assertSameOrigin();
    await clearLegacyCookies();
    const id = await currentSessionId();
    return { user: await authenticatedUser({ id, service: sessions() }) };
  } catch (error) {
    if (error instanceof SessionError && error.status === 401) {
      // Do not delete cookies here: a delayed response from an old session could erase a new login.
      return { user: null, status: 401 };
    }
    return { user: null, status: error instanceof SessionError ? error.status : 503, error: "Chưa thể kiểm tra phiên đăng nhập. Vui lòng thử lại." };
  }
}

export async function logout(): Promise<{ error?: string }> {
  await assertSameOrigin();
  try {
    const id = (await cookies()).get(sessionCookie)?.value;
    if (id) await sessions().logout(id, randomUUID());
    return {};
  } catch {
    return { error: "Đã xóa cookie trên trình duyệt này. Chưa thể xóa phiên BFF trên máy chủ." };
  } finally { await clearCookies(); }
}
