import { Suspense } from "react";
import { ProfilePage } from "@/components/profile-page";
import { PageSkeleton } from "@/components/ui";

export const metadata = { title: "Tài khoản" };
export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProfilePage />
    </Suspense>
  );
}
