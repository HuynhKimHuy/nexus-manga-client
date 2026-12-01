import { MangaDetail } from "@/components/manga-detail";



export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MangaDetail id={id} />;
}
