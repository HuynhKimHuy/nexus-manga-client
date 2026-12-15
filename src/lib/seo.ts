import type { Metadata } from "next";
import type { Manga } from "./types";

export const siteName = "Nexus Manga";
export const siteDescription = "Đọc manga tiếng Việt, khám phá truyện mới cập nhật và tìm những bộ manga yêu thích cùng Nexus Manga.";

export function siteConfig() {
  const configured = process.env.NEXUS_SITE_URL?.trim();
  const url = new URL(configured || "http://localhost:3001");
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("NEXUS_SITE_URL must use http or https.");
  const local = /^(localhost|127\..*|0\.0\.0\.0|\[::1\])$/.test(url.hostname);
  return {
    url: new URL(url.origin),
    indexable: Boolean(configured) && !local && process.env.NEXUS_SEO_INDEXING !== "false",
  };
}

export function pageMetadata({ title, description, path, image, noindex = false }: {
  title: string;
  description: string;
  path: string;
  image?: string | null;
  noindex?: boolean;
}): Metadata {
  const { indexable } = siteConfig();
  const images = image ? [{ url: image, alt: title }] : [{ url: "/og", width: 1200, height: 630, alt: "Nexus Manga – Đọc truyện manga tiếng Việt" }];
  return {
    title,
    description,
    alternates: { canonical: path },
    robots: { index: indexable && !noindex, follow: true, googleBot: { index: indexable && !noindex, follow: true, "max-image-preview": "large" } },
    openGraph: { type: "website", locale: "vi_VN", siteName, title: `${title} | ${siteName}`, description, url: path, images },
    twitter: { card: "summary_large_image", title: `${title} | ${siteName}`, description, images },
  };
}

export function mangaDescription(manga: Manga) {
  return manga.description?.trim().slice(0, 160) || `Đọc ${manga.title}${manga.author ? ` của ${manga.author}` : ""} tại Nexus Manga. Xem thông tin truyện, danh sách chương và tiếp tục hành trình đọc manga của bạn.`;
}

export function serializeJsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export function mangaStructuredData(manga: Manga) {
  const base = siteConfig().url;
  const url = new URL(`/manga/${manga.id}`, base).href;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ComicSeries",
        "@id": `${url}#series`,
        name: manga.title,
        url,
        description: mangaDescription(manga),
        ...(manga.cover ? { image: manga.cover } : {}),
        ...(manga.author ? { author: { "@type": "Person", name: manga.author } } : {}),
        ...(manga.genres.length ? { genre: manga.genres } : {}),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Trang chủ", item: base.href },
          { "@type": "ListItem", position: 2, name: "Khám phá manga", item: new URL("/browse", base).href },
          { "@type": "ListItem", position: 3, name: manga.title, item: url },
        ],
      },
    ],
  };
}
