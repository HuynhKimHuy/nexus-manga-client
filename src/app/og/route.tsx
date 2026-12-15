import { ImageResponse } from "next/og";

export function GET() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "70px 80px", background: "linear-gradient(125deg, #101522, #30264c)", color: "#ebedf8", fontFamily: "sans-serif", borderBottom: "12px solid #b29aff" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}><div style={{ display: "flex", width: 42, height: 42, background: "#b29aff", borderRadius: 10 }} /><div style={{ display: "flex", fontSize: 30, fontWeight: 700, letterSpacing: 5 }}>NEXUS MANGA</div></div>
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}><div style={{ display: "flex", fontSize: 72, fontWeight: 700, letterSpacing: -2 }}>Thế giới manga của bạn.</div><div style={{ display: "flex", fontSize: 30, color: "#c7b5ff" }}>Đọc. Khám phá. Kết nối.</div></div>
      <div style={{ display: "flex", fontSize: 22, color: "#abb5cd" }}>Những câu chuyện hay, luôn ở đây.</div>
    </div>,
    { width: 1200, height: 630, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
