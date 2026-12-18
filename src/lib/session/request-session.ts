import "server-only";
import { cookies, headers } from "next/headers";
import { SessionService, sessionCookie } from "./session.service.ts";
import { SessionError } from "./token.service.ts";

export function sessions() {
  try { return new SessionService(); }
  catch { throw new SessionError(503, "SessionStoreUnavailable"); }
}
export async function assertSameOrigin() {
  const incoming = await headers();
  const origin = incoming.get("origin");
  const configured = process.env.NEXUS_SESSION_ORIGIN ?? process.env.NEXUS_SITE_URL;
  const expected = configured ? new URL(configured).origin
    : process.env.NODE_ENV !== "production" ? `http://${incoming.get("host")}` : undefined;
  if (!origin || !expected || origin !== expected || incoming.get("sec-fetch-site") === "cross-site") throw new SessionError(403, "CsrfRejected");
}
export async function currentSessionId() {
  const id = (await cookies()).get(sessionCookie)?.value;
  if (!id) throw new SessionError(401, "MissingSession");
  return id;
}
export async function clearLegacyCookies() {
  const store = await cookies();
  // Old credentials are never imported into the new store; users sign in once after rollout.
  if (store.get("nexus-manga:access")) store.delete("nexus-manga:access");
  if (store.get("nexus-manga:refresh")) store.delete("nexus-manga:refresh");
}
export async function clearCookies() {
  (await cookies()).delete(sessionCookie);
  await clearLegacyCookies();
}
export async function saveSessionCookie(id: string, expires: Date) {
  await clearCookies();
  (await cookies()).set(sessionCookie, id, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", expires });
}
