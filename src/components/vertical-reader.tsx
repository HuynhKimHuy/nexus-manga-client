"use client";

import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type Ref,
} from "react";
import type { ReaderSettings } from "@/lib/types";
import type { ReaderHandle } from "./reader-hooks";
import { ReaderImage } from "./reader-image";

export function VerticalReader({
  pages,
  title,
  settings,
  initialPage,
  onPageChange,
  children,
  ref,
}: {
  pages: string[];
  title: string;
  settings: ReaderSettings;
  initialPage: number;
  onPageChange: (first: number, last: number) => void;
  children: React.ReactNode;
  ref?: Ref<ReaderHandle>;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const pageRef = useRef(initialPage);
  const anchor = useRef({ page: initialPage, offset: 0 });
  // A continuous strip shares one width; fitting each page to height breaks it.
  const fit = settings.fit === "custom" ? "custom" : "width";
  const report = useEffectEvent(onPageChange);
  const nodes = () =>
    Array.from(
      scroller.current?.querySelectorAll<HTMLElement>("[data-reader-page]") ??
        [],
    );
  const goTo = (page: number) => {
    const target = Math.max(1, Math.min(pages.length, page));
    pageRef.current = target;
    anchor.current = { page: target, offset: 0 };
    const element = nodes()[target - 1];
    if (element && scroller.current)
      scroller.current.scrollTop = element.offsetTop;
  };
  useImperativeHandle(ref, () => ({
    goTo,
    turn: (delta) => goTo(pageRef.current + delta),
  }));

  useLayoutEffect(() => {
    goTo(pageRef.current);
  }, [fit, settings.width]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const sheets = nodes();
    let frame = 0;
    function measure() {
      if (!element) return;
      const line = element.scrollTop + 2;
      let lo = 0,
        hi = sheets.length - 1;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (sheets[mid].offsetTop + sheets[mid].offsetHeight <= line)
          lo = mid + 1;
        else hi = mid;
      }
      const first = lo + 1;
      const atEnd =
        element.scrollTop + element.clientHeight >= element.scrollHeight - 4;
      pageRef.current = first;
      anchor.current = {
        page: first,
        offset: element.scrollTop - (sheets[lo]?.offsetTop ?? 0),
      };
      report(first, atEnd ? pages.length : first);
    }
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    // Keep the same page anchored when lazy images above it reveal their real size.
    const observer = new ResizeObserver(() => {
      const target = sheets[anchor.current.page - 1];
      if (target) element.scrollTop = target.offsetTop + anchor.current.offset;
      onScroll();
    });
    sheets.forEach((sheet) => observer.observe(sheet));
    element.addEventListener("scroll", onScroll, { passive: true });
    measure();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      element.removeEventListener("scroll", onScroll);
    };
  }, [pages]);

  return (
    <div
      ref={scroller}
      className={`mr-scroll mr-fit-${fit} ${settings.gap ? "mr-with-gap" : ""}`}
      tabIndex={0}
      aria-label="Đọc cuộn dọc"
    >
      <div
        className="mr-scroll-pages"
        style={
          { "--custom-width": `${settings.width}px` } as React.CSSProperties
        }
      >
        {pages.map((src, index) => (
          <ReaderImage
            key={`${index}:${src}`}
            src={src}
            page={index}
            title={title}
            eager={Math.abs(index + 1 - initialPage) <= 1}
          />
        ))}
      </div>
      {children}
    </div>
  );
}
