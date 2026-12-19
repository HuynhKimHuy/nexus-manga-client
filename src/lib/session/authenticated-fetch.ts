import "server-only";
import { randomUUID } from "node:crypto";
import { apiBase } from "../api-base.mjs";
import type { AuthUser } from "../auth-types";
import { SessionService, type Credential } from "./session.service.ts";
import { SessionError, authLog } from "./token.service.ts";

export type AuthenticatedRequest = { id: string; service: SessionService; credential?: Credential };

export async function authenticatedFetch(session: AuthenticatedRequest, path: string, init: RequestInit = {}) {
  if (!/^\/(users|mangas|genres)(\/|\?|$)/.test(path)) throw new Error("Invalid protected endpoint");
  const requestId = randomUUID();
  const method = init.method ?? "GET";
  const streaming = init.body instanceof ReadableStream;
  const send = async (credential: Credential) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${credential.token}`);
    headers.set("X-Request-ID", requestId);
    try {
      const timeout = AbortSignal.timeout(streaming || init.body instanceof FormData ? 180000 : 15000);
      const response = await fetch(`${apiBase()}${path}`, { ...init, method, headers, cache: "no-store", redirect: "error",
        ...(streaming ? { duplex: "half" } : {}),
        signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
      authLog(requestId, path, response.status, "api", "ResponseReceived");
      return response;
    } catch (error) {
      authLog(requestId, path, 0, "api", "NetworkOutcomeUnknown");
      throw error; // Never replay a timeout/network failure, including multipart writes.
    }
  };
  const credential = await session.service.valid(session.id, requestId);
  session.credential = credential;
  let response = await send(credential);
  if (response.status === 401) {
    const rejected = await response.clone().json().catch(() => null);
    // Nest JwtAuthGuard throws UNAUTHORIZED before interceptors/controllers perform writes.
    // Unknown/gateway 401s provide no such evidence and are never retried.
    if (rejected?.error?.code === "UNAUTHORIZED" && !streaming) {
      const fresh = await session.service.valid(session.id, requestId, credential.version);
      session.credential = fresh;
      response = await send(fresh);
      if (response.status === 401) await session.service.invalidate(fresh, "AccessRejectedAfterRefresh");
    }
  }
  return response;
}

export async function authenticatedUser(session: AuthenticatedRequest): Promise<AuthUser> {
  const requestId = randomUUID();
  const credential = await session.service.valid(session.id, requestId);
  const response = await authenticatedFetch(session, `/users/${credential.row.user_id}`);
  if (!response.ok) {
    if ((response.status === 401 || response.status === 403) && session.credential) await session.service.invalidate(session.credential, "UserAccessRejected");
    throw new SessionError(response.status, "UserLookupFailed");
  }
  const result = await response.json();
  const user = result.data ?? result;
  if (user?.id !== credential.row.user_id || typeof user.email !== "string" || !user.email || typeof user.role !== "string" || !user.role) throw new SessionError(503, "InvalidUserResponse");
  if (user.status && user.status !== "ACTIVE") {
    if (session.credential) await session.service.invalidate(session.credential, "AccountInactive");
    throw new SessionError(403, "AccountInactive");
  }
  return { id: user.id, email: user.email, role: user.role };
}
