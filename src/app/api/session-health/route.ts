import { connection } from "next/server";
import { sessionPool } from "@/lib/session/session.repository";
import { sessionStoreStatus } from "@/lib/session/store-diagnostics.mjs";
export async function GET() {
  await connection();
  try {
    if (!/^[A-Za-z0-9+/]{43}=$/.test(process.env.NEXUS_SESSION_ENCRYPTION_KEY ?? "")) {
      return Response.json({ status: "unavailable", reason: "SessionEncryptionKeyInvalid" }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    const store = await sessionStoreStatus(sessionPool());
    if (!store.ready) return Response.json({ status: "unavailable", reason: store.reason }, { status: 503, headers: { "Cache-Control": "no-store" } });
    return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch { return Response.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}
