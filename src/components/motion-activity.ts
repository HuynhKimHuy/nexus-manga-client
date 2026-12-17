"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

function subscribeVisibility(callback: () => void) {
  document.addEventListener("visibilitychange", callback);
  return () => document.removeEventListener("visibilitychange", callback);
}

// Share the browser's visibility state without polling or running hidden timers.
export function usePageVisible() {
  return useSyncExternalStore(subscribeVisibility, () => !document.hidden, () => true);
}

export function useMotionActivity() {
  const [element, observe] = useState<HTMLElement | null>(null);
  const [inView, setInView] = useState(true);
  const visible = usePageVisible();
  useEffect(() => {
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return { observe, active: visible && inView };
}

function subscribeHover(callback: () => void) {
  const query = matchMedia("(hover: hover) and (pointer: fine)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

export function useCanHover() {
  return useSyncExternalStore(subscribeHover,
    () => matchMedia("(hover: hover) and (pointer: fine)").matches,
    () => false);
}
