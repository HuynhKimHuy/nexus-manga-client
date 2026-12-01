import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui";
import type { Metadata } from "next";
import { AppProviders } from "@/components/providers";
import { SiteShell } from "@/components/site-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Nexus Manga | Thế giới manga của bạn",
    template: "%s | Nexus Manga",
  },
  description:
    "Khám phá những bộ manga yêu thích, theo dõi cập nhật và tiếp tục hành trình của bạn cùng Nexus Manga.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi">
      <body>
        <AppProviders>
          <Suspense fallback={<PageSkeleton />}>
            <SiteShell>{children}</SiteShell>
          </Suspense>
        </AppProviders>
      </body>
    </html>
  );
}
