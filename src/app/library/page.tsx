import { RuntimePage } from "@/components/runtime-page";
import { Suspense } from "react";
import { LibraryPage } from "@/components/library-page";
import { PageSkeleton } from "@/components/ui";

export const metadata = { title: "Thư viện của tôi", alternates: { canonical: "/library" }, robots: { index: false, follow: false } };
export default function Page() {
  return (
    <RuntimePage>
      <Suspense fallback={<PageSkeleton />}>
        <LibraryPage />
      </Suspense>
    </RuntimePage>
  );
}
