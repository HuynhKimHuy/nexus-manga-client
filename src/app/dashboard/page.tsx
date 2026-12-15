import { AdminAccess } from "@/components/admin-access";
import { RuntimePage } from "@/components/runtime-page";
import { DashboardPage } from "@/components/dashboard-page";

export const metadata = {
  title: "Dashboard",
  alternates: { canonical: "/dashboard" },
};

export default function Page() {
  return <RuntimePage><AdminAccess><DashboardPage /></AdminAccess></RuntimePage>;
}
