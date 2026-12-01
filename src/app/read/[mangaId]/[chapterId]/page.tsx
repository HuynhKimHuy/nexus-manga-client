import { ChapterReader } from "@/components/chapter-reader";

export const metadata = { title: "Đọc truyện" };

export default async function Page({
  params,
}: {
  params: Promise<{ mangaId: string; chapterId: string }>;
}) {
  const { mangaId, chapterId } = await params;
  return <ChapterReader mangaId={mangaId} chapterId={chapterId} />;
}
