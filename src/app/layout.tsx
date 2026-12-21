import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui";
import type { Metadata } from "next";
import { AppProviders } from "@/components/providers";
import { SiteShell } from "@/components/site-shell";
import { UploadWorkspaceProvider } from "@/components/upload-workspace";
import { AuthProvider } from "@/components/auth-provider";
import { connection } from "next/server";
import { getServerCatalog, getServerComicTypes } from "@/lib/server-catalog";
import { pageMetadata, serializeJsonLd, siteConfig, siteDescription, siteName } from "@/lib/seo";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  return {
    ...pageMetadata({ title: "Đọc manga tiếng Việt", description: siteDescription, path: "/" }),
    metadataBase: siteConfig().url,
    icons: {
      icon: { url: "/favicon.svg?v=20261220", type: "image/svg+xml", sizes: "any" },
      shortcut: "/favicon.svg?v=20261220",
    },
    title: {
      default: "Nexus Manga | Đọc manga tiếng Việt",
      template: "%s | Nexus Manga",
    },
  };
}

async function CatalogProviders({ children }: { children: React.ReactNode }) {
  const [catalog, comicTypes] = await Promise.all([getServerCatalog(), getServerComicTypes()]);
  const { url } = siteConfig();
  return <AppProviders initialCatalog={catalog} initialComicTypes={comicTypes}>
    <AuthProvider>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd({
        "@context": "https://schema.org", "@type": "WebSite", name: siteName,
        url: url.href, description: siteDescription, inLanguage: "vi-VN",
      }) }} />
      <UploadWorkspaceProvider>
        <Suspense fallback={<PageSkeleton />}>
          <SiteShell>{children}</SiteShell>
        </Suspense>
      </UploadWorkspaceProvider>
    </AuthProvider>
  </AppProviders>;
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: `(()=>{let t;try{t=localStorage.getItem("nexus-manga:theme")}catch{}document.documentElement.dataset.theme=t==="light"||t==="dark"?t:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"})()` }} />
        <Suspense fallback={<PageSkeleton />}>
          <CatalogProviders>{children}</CatalogProviders>
        </Suspense>
      </body>
    </html>
  );
}
