import { readFile } from "node:fs/promises";
import pg from "pg";
import nextEnv from "@next/env";
import { sessionStoreFailure } from "../src/lib/session/store-diagnostics.mjs";

nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production", { info() {}, error() {} });

const direction = process.argv[2] ?? "up";
if (!["up", "down"].includes(direction)) throw new Error("Use session-migrate.mjs up|down");
const url = process.env.NEXUS_SESSION_MIGRATION_URL;
if (!url) throw new Error("Set NEXUS_SESSION_MIGRATION_URL to a dedicated BFF database using its owner role");
const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5000, statement_timeout: 10000 });
try {
  await client.connect();
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(614739821)");
  const { rows: [db] } = await client.query(`SELECT current_database() AS name,
    COALESCE(to_regclass('public.tbl_users'),to_regclass('public.users')) AS users, COALESCE(to_regclass('public.tbl_mangas'),to_regclass('public.mangas')) AS mangas`);
  if (db.name === 'nexus_manga_import' || db.users || db.mangas) throw new Error("Use a separate BFF database, never the manga database");
  await client.query(`CREATE TABLE IF NOT EXISTS public.bff_schema_migrations
    (version integer PRIMARY KEY, installed_at timestamptz NOT NULL DEFAULT clock_timestamp())`);
  const versions = direction === "up" ? [1, 2] : [2, 1];
  for (const version of versions) {
    const installed = (await client.query("SELECT version FROM public.bff_schema_migrations WHERE version=$1", [version])).rowCount > 0;
    if (installed !== (direction === "up")) {
      const name = String(version).padStart(3, "0");
      await client.query(await readFile(new URL(`../migrations/session/${name}.${direction}.sql`, import.meta.url), "utf8"));
      await client.query(direction === "up" ? "INSERT INTO public.bff_schema_migrations(version) VALUES ($1)" : "DELETE FROM public.bff_schema_migrations WHERE version=$1", [version]);
    }
  }
  if (direction === "up") {
    // Provision the fixed runtime role separately; this runner never creates or logs a password.
    await client.query("GRANT USAGE ON SCHEMA bff_session TO nexus_bff_session");
    await client.query("GRANT SELECT, INSERT, UPDATE, DELETE ON bff_session.sessions TO nexus_bff_session");
    await client.query("REVOKE ALL ON public.bff_schema_migrations FROM nexus_bff_session");
  }
  await client.query("COMMIT");
  console.info(`BFF session migration ${direction} complete`);
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  console.error(`BFF session migration failed (${sessionStoreFailure(error)}); transaction rolled back. Check database availability, owner privileges and dedicated database configuration.`);
  process.exitCode = 1;
} finally { await client.end().catch(() => {}); }
