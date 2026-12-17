"use client";

import { useEffect, useState } from "react";
import type { AdminResult } from "@/lib/admin-types";
const message = (error: unknown) => error instanceof Error ? error.message : "Không thể hoàn tất yêu cầu. Vui lòng thử lại.";

export function useAdminData<T>(loader: () => Promise<AdminResult<T>>, initial: T, revision = 0) {
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    loader().then((result) => {
      if (cancelled) return;
      if (result.error) setError(result.error);
      else if (result.data !== undefined) { setData(result.data); setError(""); }
    }).catch((error) => { if (!cancelled) setError(message(error)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [loader, attempt, revision]);
  const reload = () => { setLoading(true); setError(""); setAttempt((value) => value + 1); };
  return { data, loading, error, setError, reload };
}

