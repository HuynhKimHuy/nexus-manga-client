import { connection } from "next/server";
import { sessionPool } from "@/lib/session/session.repository";
export async function GET() {
  await connection();
  try {
    if (!/^[A-Za-z0-9+/]{43}=$/.test(process.env.NEXUS_SESSION_ENCRYPTION_KEY ?? "")) throw new Error("Invalid configuration");
    await sessionPool().query("SELECT id_hash FROM bff_session.sessions LIMIT 0");
    return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch { return Response.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}
