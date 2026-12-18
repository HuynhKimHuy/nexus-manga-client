"use client";

import {
  memo,
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from "react";
import type { Book } from "@openpageflip/core";
import "@openpageflip/core/styles.css";
import type { ReaderSettings } from "@/lib/types";
import { bookImageWindow, bookPageRatio, visibleBookPages } from "@/lib/reader-settings";
import { ReaderImage } from "./reader-image";
import { useReducedMotion, type ReaderHandle } from "./reader-hooks";

export const BookReader = memo(function BookReader({
  pages,
  title,
  settings,
  initialPage,
  onPageChange,
  onBusyChange,
  onFallback,
  ref,
}: {
  pages: string[];
  title: string;
  settings: ReaderSettings;
  initialPage: number;
  onPageChange: (first: number, last: number) => void;
  onBusyChange: (busy: boolean) => void;
  onFallback: () => void;
  ref?: Ref<ReaderHandle>;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<Book | null>(null);
  const pageRef = useRef(initialPage);
  const [double, setDouble] = useState(false);
  const [openingPage] = useState(initialPage);
  const [pageRatios, setPageRatios] = useState<Record<string, number>>({});
  const reduced = useReducedMotion();
  const animate = settings.animation && !reduced;
  const [view, setView] = useState({
    first: initialPage,
    last: initialPage,
    ready: false,
    failed: false,
  });
  const report = useEffectEvent(onPageChange);
  const busy = useEffectEvent(onBusyChange);
  const press = useRef<{
    x: number;
    y: number;
    id: number;
    bounds?: DOMRect;
  } | null>(null);
  const window = bookImageWindow(view.first, view.last, pages.length);
  const ratio = bookPageRatio(
    pages.slice(view.first - 1, visibleBookPages(view.first, pages.length, double).last)
      .map((src) => pageRatios[src]),
  );

  // Wait for the opening spread to settle instead of creating a provisional
  // engine and immediately destroying it when the first image reveals its size.
  const openingReady = pages.slice(openingPage - 1,
    visibleBookPages(openingPage, pages.length, double).last)
    .every((src) => pageRatios[src] !== undefined);
  const recordRatio = useCallback((src: string, ratio?: number) => {
    setPageRatios((current) => {
      const next = ratio ?? current[src] ?? 764 / 1200;
      return current[src] === next ? current : { ...current, [src]: next };
    });
  }, []);

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const measure = () =>
      setDouble(settings.display === "double" && element.clientWidth >= 760);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [settings.display]);

  useEffect(() => {
    if (!openingReady) return;
    let cancelled = false;
    let book: Book | undefined;
    import("@openpageflip/core")
      .then(({ createBook }) => {
        if (cancelled || !host.current) return;
        book = createBook(host.current, {
          width: 1200 * ratio,
          height: 1200,
          size: "stretch",
          autoSize: false,
          minWidth: 1,
          maxWidth: 8192,
          layout: double ? "spread" : "single",
          binding: settings.direction === "rtl" ? "right" : "left",
          startPage: Math.max(
            0,
            Math.min(pages.length - 1, pageRef.current - 1),
          ),
          cover: false,
          shadows: true,
          shadowOpacity: 0.3,
          flipDuration: 620,
          easing: (t) => t * t * (3 - 2 * t),
          click: animate ? "edges" : "off",
          drag: animate,
          swipe: animate,
          hover: animate,
          ignoreDragOn: animate
            ? "a, button, input, select, textarea, [data-opf-no-flip]"
            : "*",
        });
        engine.current = book;
        const sync = () => {
          if (cancelled || !book) return;
          const range = visibleBookPages(book.page + 1, pages.length, book.orientation === "landscape");
          const requested = pageRef.current;
          const readingPage = requested >= range.first && requested <= range.last ? requested : range.first;
          pageRef.current = readingPage;
          setView({ ...range, ready: true, failed: false });
          report(readingPage, range.last);
          busy(false);
        };
        book.on("init", sync);
        book.on("flip", sync);
        book.on("changeState", ({ state }) => {
          busy(state === "flipping" || state === "user_fold");
        });
        // Per-frame progress goes directly to the DOM, never through React state.
        book.on("flipProgress", ({ progress }) => {
          host.current?.style.setProperty("--turn-progress", String(progress));
        });
      })
      .catch(() => {
        book?.destroy();
        if (!cancelled) {
          engine.current = null;
          setView((v) => ({ ...v, failed: true }));
          busy(false);
        }
      });
    return () => {
      cancelled = true;
      engine.current = null;
      book?.destroy();
    };
  }, [pages, double, settings.direction, animate, ratio, openingReady]);

  // The engine owns the outer sheets; React only changes their image children.
  useLayoutEffect(() => {
    engine.current?.redraw();
  }, [view.first, view.last]);

  function turn(delta: number) {
    const book = engine.current;
    if (!book || book.state === "flipping" || book.state === "user_fold")
      return;
    if (animate) {
      if (delta > 0) void book.flipNext("bottom");
      else void book.flipPrev("bottom");
    } else if (delta > 0) book.turnNext();
    else book.turnPrev();
  }
  useImperativeHandle(ref, () => ({
    turn,
    goTo(page) {
      const book = engine.current;
      if (!book || book.state === "flipping" || book.state === "user_fold")
        return;
      // Arbitrary jumps are instant: no need to decode all intervening spreads.
      pageRef.current = Math.max(1, Math.min(pages.length, page));
      book.turnTo(pageRef.current - 1);
    },
  }));

  if (view.failed)
    return (
      <div className="mr-message" role="alert">
        <h2>Chưa thể mở dạng sách</h2>
        <button type="button" onClick={onFallback}>
          Đọc cuộn dọc
        </button>
      </div>
    );

  return (
    <div
      ref={viewport}
      className={`mr-book-viewport ${settings.fit === "width" ? "mr-book-width" : ""}`}
    >
      <div
        className={`mr-book-stage ${view.ready ? "is-ready" : ""}`}
        style={{
          aspectRatio: `${ratio * (double ? 2 : 1)}`,
          maxWidth:
            settings.fit === "custom"
              ? `${settings.width * (double ? 2 : 1)}px`
              : undefined,
        }}
      >
        {!view.ready && (
          <div className="mr-book-loading" role="status">
            Đang mở chương…
          </div>
        )}
        <div
          ref={host}
          className="mr-book-host"
          tabIndex={0}
          role="group"
          aria-roledescription="sách manga"
          aria-label={`${title}, trang ${view.first}${view.last !== view.first ? `–${view.last}` : ""} / ${pages.length}`}
          aria-describedby="reader-help"
          onPointerDown={(event) => {
            if (
              animate ||
              event.button !== 0 ||
              (event.target as Element).closest("button, a, input, select")
            )
              return;
            press.current = {
              x: event.clientX,
              y: event.clientY,
              id: event.pointerId,
              bounds: (event.target as Element)
                .closest(".mr-sheet")
                ?.getBoundingClientRect(),
            };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerCancel={() => {
            press.current = null;
          }}
          onPointerUp={(event) => {
            const start = press.current;
            press.current = null;
            if (animate || !start || start.id !== event.pointerId) return;
            const dx = event.clientX - start.x,
              dy = event.clientY - start.y;
            if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) {
              turn(dx > 0 === (settings.direction === "rtl") ? 1 : -1);
            } else if (Math.abs(dx) < 8 && Math.abs(dy) < 8) {
              const page = start.bounds;
              if (!page) return;
              const position = (event.clientX - page.left) / page.width;
              if (position < 0.2) turn(settings.direction === "rtl" ? 1 : -1);
              else if (position > 0.8)
                turn(settings.direction === "rtl" ? -1 : 1);
            }
          }}
        >
          {pages.map((src, index) => (
            <div key={`${index}:${src}`} className="mr-sheet">
              <div
                className="mr-sheet-content"
                inert={index < view.first - 1 || index > view.last - 1}
              >
                {index >= window.start && index <= window.end ? (
                  <BookPageImage
                    src={src}
                    page={index}
                    title={title}
                    ratio={pageRatios[src]}
                    visible={index >= view.first - 1 && index <= view.last - 1}
                    onRatio={recordRatio}
                  />
                ) : (
                  <div className="mr-unloaded-page" aria-hidden="true" />
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}, (previous, next) =>
  // initialPage is a mount seed; the engine and view state own subsequent turns.
  previous.pages === next.pages && previous.title === next.title &&
  previous.ref === next.ref && previous.onPageChange === next.onPageChange &&
  previous.onBusyChange === next.onBusyChange && previous.onFallback === next.onFallback &&
  (Object.keys(previous.settings) as (keyof ReaderSettings)[])
    .every((key) => previous.settings[key] === next.settings[key]),
);

const BookPageImage = memo(function BookPageImage({ src, page, title, ratio, visible, onRatio }: {
  src: string;
  page: number;
  title: string;
  ratio?: number;
  visible: boolean;
  onRatio: (src: string, ratio?: number) => void;
}) {
  const dimensions = useCallback((width: number, height: number) => onRatio(src, width / height), [src, onRatio]);
  // Errors also settle: the retry UI must remain usable if an opening image fails.
  const settled = useCallback(() => onRatio(src), [src, onRatio]);
  return <ReaderImage src={src} page={page} title={title} eager initialRatio={ratio}
    fetchPriority={visible ? "high" : "low"} onDimensions={dimensions} onLoad={settled} />;
});
