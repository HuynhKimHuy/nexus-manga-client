export function apiBase() {
  const base = (process.env.NEXUS_API_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "");
  const prefix = (process.env.NEXUS_API_PREFIX ?? "/api/v1").trim().replace(/^\/+|\/+$/g, "");
  if (!prefix || base.endsWith(`/${prefix}`)) return base;
  return `${base}/${prefix}`;
}
