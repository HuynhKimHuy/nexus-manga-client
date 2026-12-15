import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { siteConfig } from "@/lib/seo";

export default async function robots(): Promise<MetadataRoute.Robots> {
  await connection();
  const { url, indexable } = siteConfig();
  if (!indexable) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    // Crawlers must be able to read noindex on account and search pages.
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: new URL("/sitemap.xml", url).href,
  };
}
