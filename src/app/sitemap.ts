import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/seo";
import { getServerCatalog } from "@/lib/server-catalog";
import { connection } from "next/server";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const { url, indexable } = siteConfig();
  if (!indexable) return [];
  const catalog = await getServerCatalog();
  if (catalog.error) throw new Error("Cannot generate sitemap while the catalog API is unavailable.");
  return [
    ...["/", "/browse", "/rankings"].map((path) => ({ url: new URL(path, url).href })),
    ...catalog.data.map((manga) => ({
      url: new URL(`/manga/${manga.id}`, url).href,
      ...(Number.isFinite(Date.parse(manga.updatedAt)) ? { lastModified: new Date(manga.updatedAt) } : {}),
    })),
  ];
}
