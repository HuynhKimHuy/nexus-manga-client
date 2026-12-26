import pg from "pg";
import nextEnv from "@next/env";
import { sessionStoreStatus } from "../src/lib/session/store-diagnostics.mjs";
nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production", { info() {}, error() {} });
const pool = new pg.Pool({ connectionString: process.env.NEXUS_SESSION_DATABASE_URL, connectionTimeoutMillis: 3000, statement_timeout: 3000 });
try {
  if (!process.env.NEXUS_SESSION_DATABASE_URL || !/^[A-Za-z0-9+/]{43}=$/.test(process.env.NEXUS_SESSION_ENCRYPTION_KEY ?? "")) throw new Error("Invalid configuration");
  const store = await sessionStoreStatus(pool);
  if (!store.ready) {
    console.error(`Session store unavailable: ${store.reason}`);
    process.exitCode = 1;
  } else {
    console.info("Session store ready");
  }
} catch { console.error("Session store unavailable"); process.exitCode = 1; }
finally { await pool.end(); }
