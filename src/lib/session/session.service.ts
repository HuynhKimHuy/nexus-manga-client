import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { SessionRepository, type SessionRow } from "./session.repository.ts";
import { encryptToken, decryptToken } from "./token-encryption.ts";
import { SessionError, authLog, readCredentials, tokenRequest } from "./token.service.ts";

export const sessionCookie = "nexus-manga:session";
export function sessionHash(id: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(id)) throw new SessionError(401, "InvalidSessionId");
  return createHash("sha256").update(id).digest("hex");
}
function context(row: SessionRow, kind: string) { return `${row.id_hash}:${row.user_id}:${row.backend_session_id}:${kind}`; }
function decrypt(row: SessionRow, kind: "access" | "refresh") {
  const value = kind === "access" ? row.access_token : row.refresh_token;
  if (!value) throw new SessionError(401, "MissingCredential");
  return decryptToken(value, context(row, kind));
}
export type Credential = { token: string; version: number; row: SessionRow };

export class SessionService {
  private readonly repository: SessionRepository;
  constructor(repository = new SessionRepository()) { this.repository = repository; }
  async create(response: Response) {
    const credentials = await readCredentials(response);
    if (credentials.user?.id !== credentials.claims.userId || typeof credentials.user?.email !== "string" || typeof credentials.user?.role !== "string") throw new Error("Invalid user response");
    const id = randomBytes(32).toString("base64url");
    const row: SessionRow = { id_hash: sessionHash(id), user_id: credentials.claims.userId,
      backend_session_id: credentials.claims.sessionId, access_token: null, refresh_token: null,
      access_expires_at: credentials.claims.expires, access_refresh_at: credentials.claims.refreshAt, expires_at: credentials.expires,
      refresh_state: "ready", credential_version: 0, refresh_attempt_id: null, refresh_deadline: null, failure_reason: null };
    row.access_token = encryptToken(credentials.access, context(row, "access"));
    row.refresh_token = encryptToken(credentials.refresh, context(row, "refresh"));
    try { await this.repository.insert(row); }
    catch {
      await this.revokeBackend(credentials.refresh, randomUUID());
      throw new SessionError(503, "SessionCreationFailed");
    }
    return { id, expires: row.expires_at, user: { id: credentials.user.id, email: credentials.user.email, role: credentials.user.role } };
  }
  async valid(id: string, requestId: string, rejectedVersion?: number): Promise<Credential> {
    try { return await this.readValid(id, requestId, rejectedVersion); }
    catch (error) {
      if (error instanceof SessionError) throw error;
      authLog(requestId, "/session", 503, "store", "SessionStoreUnavailable");
      throw new SessionError(503, "SessionStoreUnavailable");
    }
  }
  private async readValid(id: string, requestId: string, rejectedVersion?: number): Promise<Credential> {
    const hash = sessionHash(id);
    const waitUntil = Date.now() + 12000;
    while (true) {
      const row = await this.repository.find(hash);
      if (!row || row.refresh_state === "invalid" || row.refresh_state === "revoked") throw new SessionError(401, row?.failure_reason ?? "SessionUnavailable");
      if (row.refresh_state === "ready") {
        // A delayed 401 must not rotate credentials already replaced by another request.
        if (row.access_refresh_at.getTime() > Date.now() && row.credential_version !== rejectedVersion) {
          try { return { token: decrypt(row, "access"), version: row.credential_version, row }; }
          catch { await this.repository.invalidate(hash, "CredentialDecryptionFailed", row.credential_version); throw new SessionError(401, "CredentialDecryptionFailed"); }
        }
        const attempt = randomUUID();
        const claimed = await this.repository.claim(hash, row.credential_version, attempt);
        if (claimed) return this.refresh(claimed, attempt, requestId);
      }
      if (Date.now() >= waitUntil) throw new SessionError(503, "RefreshPending");
      await delay(75 + Math.random() * 50);
    }
  }
  private async refresh(row: SessionRow, attempt: string, requestId: string): Promise<Credential> {
    let replacement: string | undefined;
    let old: string | undefined;
    try {
      old = decrypt(row, "refresh");
      authLog(requestId, "/auth/refresh", 0, "claimed", "RefreshStarted");
      const response = await tokenRequest("/auth/refresh", {}, requestId, old);
      authLog(requestId, "/auth/refresh", response.status, "backend", response.ok ? "RefreshResponseReceived" : "RefreshRejected");
      if (!response.ok) throw new SessionError(response.status === 403 ? 403 : 401, response.status === 401 || response.status === 403 ? "RefreshRejected" : "RefreshOutcomeUnknown");
      const fresh = await readCredentials(response);
      replacement = fresh.refresh;
      if (fresh.claims.userId !== row.user_id || fresh.claims.sessionId !== row.backend_session_id || fresh.expires.getTime() !== row.expires_at.getTime()) throw new SessionError(401, "CredentialIdentityMismatch");
      const saved = await this.repository.complete(row, attempt,
        encryptToken(fresh.access, context(row, "access")), encryptToken(fresh.refresh, context(row, "refresh")), fresh.claims.expires, fresh.claims.refreshAt);
      if (!saved) throw new SessionError(401, "RefreshSuperseded");
      authLog(requestId, "/auth/refresh", 200, "persisted", "RefreshSucceeded");
      return { token: fresh.access, version: row.credential_version + 1,
        row: { ...row, access_expires_at: fresh.claims.expires, access_refresh_at: fresh.claims.refreshAt, credential_version: row.credential_version + 1, refresh_state: "ready" } };
    } catch (error) {
      const reason = error instanceof SessionError ? error.reason : "RefreshOutcomeUnknown";
      // If persistence is unavailable, the committed refreshing state remains a tombstone.
      await this.repository.invalidate(row.id_hash, reason, row.credential_version, attempt).catch(() => {});
      // This endpoint revokes by session even for a consumed refresh token. It never rotates.
      await this.revokeBackend(replacement ?? old, requestId);
      authLog(requestId, "/auth/refresh", error instanceof SessionError ? error.status : 401, "failed", reason);
      throw new SessionError(error instanceof SessionError ? error.status : 401, reason);
    }
  }
  async invalidate(credential: Credential, reason: string) {
    try { await this.repository.invalidate(credential.row.id_hash, reason, credential.version); }
    catch { throw new SessionError(503, "SessionStoreUnavailable"); }
  }
  async logout(id: string, requestId: string) {
    const row = await this.repository.revoke(sessionHash(id));
    if (row?.refresh_token) await this.revokeBackend(decrypt(row, "refresh"), requestId, true);
  }
  private async revokeBackend(token: string | undefined, requestId: string, report = false) {
    if (!token) return;
    try {
      const response = await tokenRequest("/auth/revoke-refresh-token", {}, requestId, token);
      if (!response.ok && response.status !== 401) throw new Error("Revocation unavailable");
    } catch {
      authLog(requestId, "/auth/revoke-refresh-token", 503, "revoke", "BackendRevocationUnavailable");
      if (report) throw new SessionError(503, "BackendRevocationUnavailable");
    }
  }
}
