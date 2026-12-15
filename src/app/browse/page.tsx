import { RuntimePage } from "@/components/runtime-page";
import { Suspense } from "react";
import { BrowsePage } from "@/components/browse-page";
import { PageSkeleton } from "@/components/ui";
import { pageMetadata } from "@/lib/seo";
import { connection } from "next/server";

export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const params = await searchParams;
  return pageMetadata({
    title: "Khám phá manga",
    description: "Tìm truyện manga theo tên, tác giả và thể loại. Khám phá danh sách manga mới cập nhật, truyện đang tiến hành và đã hoàn thành trên Nexus Manga.",
    path: "/browse",
    noindex: Boolean(params.q?.length || params.genre || params.status || params.sort || params.page || params.comicType),
  });
}

export default function Page() {
  return (
    <RuntimePage>
      <Suspense fallback={<PageSkeleton />}>
        <BrowsePage />
      </Suspense>
    </RuntimePage>
  );
}
