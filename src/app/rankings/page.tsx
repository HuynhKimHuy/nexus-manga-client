import { RuntimePage } from "@/components/runtime-page";
import { RankingsPage } from "@/components/rankings-page";
import { connection } from "next/server";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata() {
  await connection();
  return pageMetadata({ title: "Bảng xếp hạng manga", description: "Khám phá bảng xếp hạng manga theo lượt đọc và đánh giá. Tìm bộ truyện tiếp theo của bạn trên Nexus Manga.", path: "/rankings" });
}
export default function Page() {
  return <RuntimePage><RankingsPage /></RuntimePage>;
}
