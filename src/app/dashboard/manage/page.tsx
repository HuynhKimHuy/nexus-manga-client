import { AdminAccess } from "@/components/admin-access";
import { RuntimePage } from "@/components/runtime-page";
import { AdminManager } from "@/components/admin-manager";

export const metadata = { title: "Quản lý nội dung" };
export default function Page() { return <RuntimePage><AdminAccess><AdminManager /></AdminAccess></RuntimePage>; }
