import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  allowedDevOrigins: [
    "psp-plasma-link-difference.trycloudflare.com",
    "invitation-dozen-greeting-dat.trycloudflare.com",
    "relates-porcelain-continue-bin.trycloudflare.com",
    "solve-extends-evanescence-radiation.trycloudflare.com",
  ],
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Keep strict checking and prerendering compatible with restricted runners.
    useTypeScriptCli: false,
    workerThreads: true,
    cpus: 2,
  },
};

export default nextConfig;
