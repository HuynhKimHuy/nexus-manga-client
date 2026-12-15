import { RuntimePage } from "@/components/runtime-page";
import { MangaDetail } from "@/components/manga-detail";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui";
import { notFound } from "next/navigation";
import { getServerCatalog, getServerChapters } from "@/lib/server-catalog";
import { mangaDescription, mangaStructuredData, pageMetadata, serializeJsonLd } from "@/lib/seo";
type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const catalog = await getServerCatalog();
  const manga = catalog.data.find((item) => item.id === id);
  if (!manga) {
    if (!catalog.error) notFound();
    return pageMetadata({ title: "Chưa thể tải truyện", description: "Vui lòng thử lại sau.", path: `/manga/${encodeURIComponent(id)}`, noindex: true });
  }
  return pageMetadata({ title: `${manga.title} – Đọc manga tiếng Việt`, description: mangaDescription(manga), path: `/manga/${manga.id}`, image: manga.cover });
}

async function MangaContent({ params }: Props) {
  const { id } = await params;
  const catalog = await getServerCatalog();
  const manga = catalog.data.find((item) => item.id === id);
  if (!manga && !catalog.error) notFound();
  const chapters = manga ? await getServerChapters(id) : undefined;
  return <>
    {manga && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(mangaStructuredData(manga)) }} />}
    <MangaDetail id={id} initialChapters={chapters} />
  </>;
}

export default function Page({ params }: Props) {
  return <RuntimePage><Suspense fallback={<PageSkeleton />}><MangaContent params={params} /></Suspense></RuntimePage>;
}
