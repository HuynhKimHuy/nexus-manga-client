import pg from "pg";
const pool = new pg.Pool({ connectionString: process.env.NEXUS_SESSION_DATABASE_URL, connectionTimeoutMillis: 3000, statement_timeout: 3000 });
try {
  if (!process.env.NEXUS_SESSION_DATABASE_URL || !/^[A-Za-z0-9+/]{43}=$/.test(process.env.NEXUS_SESSION_ENCRYPTION_KEY ?? "")) throw new Error("Invalid configuration");
  await pool.query("SELECT id_hash FROM bff_session.sessions LIMIT 0");
  console.info("Session store ready");
} catch { console.error("Session store unavailable"); process.exitCode = 1; }
finally { await pool.end(); }
