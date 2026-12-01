import { Suspense } from "react";
import { LibraryPage } from "@/components/library-page";
import { PageSkeleton } from "@/components/ui";

export const metadata = { title: "Thư viện của tôi" };
export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <LibraryPage />
    </Suspense>
  );
}
