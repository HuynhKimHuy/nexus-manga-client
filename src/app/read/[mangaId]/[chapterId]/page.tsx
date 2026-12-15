import { RuntimePage } from "@/components/runtime-page";
import { ChapterReader } from "@/components/chapter-reader";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui";
import { getServerCatalog, getServerChapters } from "@/lib/server-catalog";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ mangaId: string; chapterId: string }> }) {
  const { mangaId, chapterId } = await params;
  const [catalog, chapters] = await Promise.all([getServerCatalog(), getServerChapters(mangaId)]);
  const manga = catalog.data.find((item) => item.id === mangaId);
  const chapter = chapters.data.find((item) => item.id === chapterId);
  return pageMetadata({
    title: manga && chapter ? `${manga.title} – Chương ${chapter.number}` : "Đọc truyện",
    description: manga && chapter ? `Đọc ${manga.title} chương ${chapter.number} trên Nexus Manga.` : "Đọc manga trên Nexus Manga.",
    path: `/read/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`,
    image: manga?.cover,
    noindex: true,
  });
}

async function ReaderContent({
  params,
}: {
  params: Promise<{ mangaId: string; chapterId: string }>;
}) {
  const { mangaId, chapterId } = await params;
  return <ChapterReader mangaId={mangaId} chapterId={chapterId} />;
}

export default function Page({ params }: { params: Promise<{ mangaId: string; chapterId: string }> }) {
  return <RuntimePage><Suspense fallback={<PageSkeleton />}><ReaderContent params={params} /></Suspense></RuntimePage>;
}
