import { RuntimePage } from "@/components/runtime-page";
import { Suspense } from "react";
import { ProfilePage } from "@/components/profile-page";
import { PageSkeleton } from "@/components/ui";

export const metadata = { title: "Tài khoản", alternates: { canonical: "/profile" }, robots: { index: false, follow: false } };
export default function Page() {
  return (
    <RuntimePage>
      <Suspense fallback={<PageSkeleton />}>
        <ProfilePage />
      </Suspense>
    </RuntimePage>
  );
}
