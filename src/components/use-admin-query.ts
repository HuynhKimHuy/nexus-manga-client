"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

// Reflect controlled inputs immediately while Next reconciles the history
// transition, and synchronize links, reloads and browser Back/Forward.
export function useAdminQuery() {
  const url = useSearchParams().toString();
  const mountedPath = useRef(usePathname());
  const [navigation, setNavigation] = useState({ observed: url, value: url });
  if (navigation.observed !== url) setNavigation({ observed: url, value: url });
  const params = useMemo(() => new URLSearchParams(navigation.value), [navigation.value]);
  const update = useCallback((edit: (next: URLSearchParams) => void, replace = false) => {
    // A suspended route may retain its previous UI during navigation. Its
    // pending debounce/default-selection effects must not edit the destination.
    if (window.location.pathname !== mountedPath.current) return;
    const next = new URLSearchParams(window.location.search);
    edit(next);
    const href = window.location.pathname + (next.size ? `?${next}` : "");
    if (href === window.location.pathname + window.location.search) return;
    setNavigation({ observed: url, value: next.toString() });
    window.history[replace ? "replaceState" : "pushState"](null, "", href);
  }, [url]);
  return { params, update };
}
