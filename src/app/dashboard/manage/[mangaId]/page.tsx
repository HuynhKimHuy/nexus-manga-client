import { Suspense } from "react";
import { AdminAccess } from "@/components/admin-access";
import { AdminMangaDetail } from "@/components/admin-manga-detail";
import { RuntimePage } from "@/components/runtime-page";
import { PageSkeleton } from "@/components/ui";

export const metadata = { title: "Quản lý chương và ảnh trang" };

async function Content({ params }: { params: Promise<{ mangaId: string }> }) {
  const { mangaId } = await params;
  return <AdminMangaDetail key={mangaId} mangaId={mangaId} />;
}
export default function Page({ params }: { params: Promise<{ mangaId: string }> }) {
  return <RuntimePage><AdminAccess><Suspense fallback={<PageSkeleton />}><Content params={params} /></Suspense></AdminAccess></RuntimePage>;
}
