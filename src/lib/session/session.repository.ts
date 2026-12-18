import "server-only";
import { Pool } from "pg";

export interface SessionRow {
  id_hash: string;
  backend_session_id: string;
  user_id: string;
  access_token: string | null;
  refresh_token: string | null;
  access_expires_at: Date;
  access_refresh_at: Date;
  expires_at: Date;
  refresh_state: "ready" | "refreshing" | "invalid" | "revoked";
  credential_version: number;
  refresh_attempt_id: string | null;
  refresh_deadline: Date | null;
  failure_reason: string | null;
}
const globalPool = globalThis as typeof globalThis & { nexusSessionPool?: Pool };
export function sessionPool() {
  if (!process.env.NEXUS_SESSION_DATABASE_URL) throw new Error("Missing session database configuration");
  return globalPool.nexusSessionPool ??= new Pool({
    connectionString: process.env.NEXUS_SESSION_DATABASE_URL,
    max: 5, connectionTimeoutMillis: 3000, idleTimeoutMillis: 30000,
    statement_timeout: 5000, query_timeout: 6000,
    application_name: "nexus-bff",
  }).on("error", () => console.error("[session] database connection lost", { reason: "DatabaseUnavailable" }));
}

export class SessionRepository {
  private readonly pool: Pool;
  constructor(pool: Pool = sessionPool()) { this.pool = pool; }
  async find(hash: string): Promise<SessionRow | undefined> {
    // Expiry and stale-attempt decisions use the database clock across instances.
    await this.pool.query(`UPDATE bff_session.sessions SET refresh_state='invalid',
      access_token=NULL, refresh_token=NULL, failure_reason=CASE WHEN expires_at <= clock_timestamp()
      THEN 'SessionExpired' ELSE 'RefreshOutcomeUnknown' END, updated_at=clock_timestamp()
      WHERE id_hash=$1 AND refresh_state IN ('ready','refreshing') AND
      (expires_at <= clock_timestamp() OR (refresh_state='refreshing' AND refresh_deadline <= clock_timestamp()))`, [hash]);
    return (await this.pool.query<SessionRow>("SELECT * FROM bff_session.sessions WHERE id_hash=$1", [hash])).rows[0];
  }
  async insert(row: SessionRow) {
    await this.pool.query(`INSERT INTO bff_session.sessions
      (id_hash,backend_session_id,user_id,access_token,refresh_token,access_expires_at,expires_at,access_refresh_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [row.id_hash,row.backend_session_id,row.user_id,row.access_token,row.refresh_token,row.access_expires_at,row.expires_at,row.access_refresh_at]);
  }
  async claim(hash: string, version: number, attempt: string) {
    // UPDATE takes a row lock; competing instances re-evaluate the predicate after waiting.
    // Commit before HTTP: a crash can never roll this claim back and reuse a consumed token.
    return (await this.pool.query<SessionRow>(`UPDATE bff_session.sessions SET
      refresh_state='refreshing',refresh_attempt_id=$3,refresh_deadline=clock_timestamp()+interval '20 seconds',updated_at=clock_timestamp()
      WHERE id_hash=$1 AND credential_version=$2 AND refresh_state='ready' AND expires_at>clock_timestamp() RETURNING *`, [hash, version, attempt])).rows[0];
  }
  async complete(row: SessionRow, attempt: string, access: string, refresh: string, expires: Date, refreshAt: Date) {
    return (await this.pool.query(`UPDATE bff_session.sessions SET access_token=$4,refresh_token=$5,
      access_expires_at=$6,access_refresh_at=$7,credential_version=credential_version+1,refresh_state='ready',
      refresh_attempt_id=NULL,refresh_deadline=NULL,updated_at=clock_timestamp()
      WHERE id_hash=$1 AND credential_version=$2 AND refresh_attempt_id=$3 AND refresh_state='refreshing'
      AND expires_at>clock_timestamp() AND refresh_deadline>clock_timestamp()`, [row.id_hash,row.credential_version,attempt,access,refresh,expires,refreshAt])).rowCount === 1;
  }
  async invalidate(hash: string, reason: string, version?: number, attempt?: string) {
    await this.pool.query(`UPDATE bff_session.sessions SET refresh_state='invalid',access_token=NULL,
      refresh_token=NULL,failure_reason=$2,updated_at=clock_timestamp() WHERE id_hash=$1
      AND refresh_state IN ('ready','refreshing') AND ($3::integer IS NULL OR credential_version=$3)
      AND ($4::uuid IS NULL OR refresh_attempt_id=$4)`, [hash,reason,version ?? null,attempt ?? null]);
  }
  async revoke(hash: string) {
    // Return the prior credential for best-effort backend revocation; local revocation wins a concurrent refresh.
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const row = (await client.query<SessionRow>("SELECT * FROM bff_session.sessions WHERE id_hash=$1 FOR UPDATE", [hash])).rows[0];
      await client.query(`UPDATE bff_session.sessions SET refresh_state='revoked',access_token=NULL,
        refresh_token=NULL,updated_at=clock_timestamp() WHERE id_hash=$1`, [hash]);
      await client.query("COMMIT");
      return row;
    } catch { await client.query("ROLLBACK").catch(() => {}); throw new Error("Session store unavailable"); }
    finally { client.release(); }
  }
}
