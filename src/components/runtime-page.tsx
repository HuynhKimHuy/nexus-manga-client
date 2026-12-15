import "server-only";

import { Suspense } from "react";
import { connection } from "next/server";

async function RequestMarker() {
  await connection();
  return null;
}

// Layouts are reused during navigation, so request-time metadata needs a
// dynamic boundary in each page, even when its visible content is static.
export function RuntimePage({ children }: { children: React.ReactNode }) {
  return <>
    <Suspense fallback={null}><RequestMarker /></Suspense>
    {children}
  </>;
}
