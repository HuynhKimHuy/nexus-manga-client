import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Next development logs otherwise include Server Action arguments (passwords).
  logging: { serverFunctions: false },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
      ],
    }];
  },
  allowedDevOrigins: [
    "psp-plasma-link-difference.trycloudflare.com",
    "invitation-dozen-greeting-dat.trycloudflare.com",
    "relates-porcelain-continue-bin.trycloudflare.com",
    "solve-extends-evanescence-radiation.trycloudflare.com",
  ],
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    serverActions: { bodySizeLimit: "100mb" },
    // Keep strict checking and prerendering compatible with restricted runners.
    useTypeScriptCli: false,
    workerThreads: true,
    cpus: 2,
  },
};

export default nextConfig;
