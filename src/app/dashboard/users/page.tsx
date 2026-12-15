import { AdminAccess } from "@/components/admin-access";
import { DashboardUsers } from "@/components/dashboard-users";
import { RuntimePage } from "@/components/runtime-page";

export const metadata = {
  title: "Người dùng",
  alternates: { canonical: "/dashboard/users" },
};

export default function Page() {
  return <RuntimePage><AdminAccess><DashboardUsers /></AdminAccess></RuntimePage>;
}
