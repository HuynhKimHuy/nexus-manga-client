import { Suspense } from "react";
import { BrowsePage } from "@/components/browse-page";
import { PageSkeleton } from "@/components/ui";

export const metadata = { title: "Khám phá manga" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BrowsePage />
    </Suspense>
  );
}
