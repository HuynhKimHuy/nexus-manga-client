// Never return PostgreSQL messages/details: failed-row details can contain tokens.
export function sessionStoreFailure(error) {
  if (error?.code === "23502" && error?.column === "backend_session_id") return "SessionSchemaUpgradeRequired";
  if (["42P01", "42703", "3F000"].includes(error?.code)) return "SessionSchemaUpgradeRequired";
  if (error?.code === "42501") return "SessionStorePermissionDenied";
  if (["28P01", "28000"].includes(error?.code)) return "SessionStoreAuthenticationFailed";
  return "SessionStoreUnavailable";
}

export async function sessionStoreStatus(pool) {
  try {
    const { rows } = await pool.query(`SELECT column_name,is_nullable FROM information_schema.columns
      WHERE table_schema='bff_session' AND table_name='sessions'`);
    const columns = new Map(rows.map(row => [row.column_name, row.is_nullable]));
    const required = ["id_hash", "user_id", "access_token", "refresh_token", "access_expires_at",
      "access_refresh_at", "expires_at", "refresh_state", "credential_version", "refresh_attempt_id",
      "refresh_deadline", "failure_reason", "updated_at"];
    if (required.some(column => !columns.has(column)) || columns.get("backend_session_id") === "NO") {
      return { ready: false, reason: "SessionSchemaUpgradeRequired" };
    }
    const { rows: [privileges] } = await pool.query(`SELECT
      has_schema_privilege(current_user,'bff_session','USAGE') AND
      has_table_privilege(current_user,'bff_session.sessions','SELECT') AND
      has_table_privilege(current_user,'bff_session.sessions','INSERT') AND
      has_table_privilege(current_user,'bff_session.sessions','UPDATE') AND
      has_table_privilege(current_user,'bff_session.sessions','DELETE') AS allowed`);
    if (!privileges?.allowed) return { ready: false, reason: "SessionStorePermissionDenied" };
    return { ready: true, reason: "SessionStoreReady" };
  } catch (error) {
    return { ready: false, reason: sessionStoreFailure(error) };
  }
}
