"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Rows3,
  Settings2,
  X,
} from "lucide-react";
import {
  chapterHref,
  mangaHref,
  type Chapter,
  type Manga,
  type ReaderSettings,
} from "@/lib/types";
import { pageProgress, resumePage } from "@/lib/reading-progress";
import { pageArrow } from "@/lib/reader-settings";
import { useCatalog, usePersonal, useChapters } from "./providers";
import { ReaderPreferences } from "./reader-preferences";
import type { ReaderHandle } from "./reader-hooks";
import "./reader.css";

function ReaderLoading() {
  return <div className="mr-mode-loading" role="status">Đang mở chế độ đọc…</div>;
}

const BookReader = dynamic(() => import("./book-reader").then((module) => module.BookReader), {
  loading: ReaderLoading,
});
const VerticalReader = dynamic(() => import("./vertical-reader").then((module) => module.VerticalReader), {
  loading: ReaderLoading,
});

export function ChapterReader({
  mangaId,
  chapterId,
}: {
  mangaId: string;
  chapterId: string;
}) {
  const { mangas, loading, error, retry, ready } = useCatalog();
  const data = useChapters(mangaId, chapterId);
  const manga = mangas.find((m) => m.id === mangaId);
  const chapter = data.chapters.find((c) => c.id === chapterId);
  if (!ready || loading || data.loading)
    return (
      <main id="main-content" className="manga-reader mr-message" role="status">
        Đang mở chương truyện…
      </main>
    );
  if (error || data.error)
    return (
      <main id="main-content" className="manga-reader mr-message" role="alert">
        <h1>Chưa thể mở truyện</h1>
        <p>{error || data.error}</p>
        <button onClick={error ? retry : data.retry}>Thử lại</button>
        <Link href="/browse">Khám phá manga</Link>
      </main>
    );
  if (!manga || !chapter || !chapter.pages.length)
    return (
      <main id="main-content" className="manga-reader mr-message">
        <h1>
          {chapter
            ? "Nội dung chương đang được cập nhật"
            : "Không tìm thấy chương truyện"}
        </h1>
        <Link href={manga ? mangaHref(manga) : "/browse"}>Về trang truyện</Link>
      </main>
    );
  return (
    <ReaderSession
      key={`${mangaId}/${chapterId}`}
      manga={manga}
      chapter={chapter}
      chapters={data.chapters}
    />
  );
}

function ReaderSession({
  manga,
  chapter,
  chapters,
}: {
  manga: Manga;
  chapter: Chapter;
  chapters: Chapter[];
}) {
  const { personal, updatePersonal } = usePersonal();
  const settings = personal.settings;
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const content = useRef<ReaderHandle>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [controls, setControls] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState(() => {
    const first = resumePage(
      personal.history.find(
        (e) => e.mangaId === manga.id && e.chapterId === chapter.id,
      ),
      chapter.pages.length,
    );
    return { first, last: first };
  });
  const progress = useRef({ ...view, mode: settings.mode });
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hovering = useRef(false);
  const busyRef = useRef(false);
  const panelOpen = useRef(false);
  const sorted = useMemo(() => [...chapters].sort((a, b) => a.number - b.number), [chapters]);
  const index = sorted.findIndex((c) => c.id === chapter.id);
  const previous = sorted[index - 1],
    next = sorted[index + 1];
  const atEnd = view.last === chapter.pages.length;
  const rtl = settings.direction === "rtl";

  const save = useCallback(() => {
    const current = progress.current;
    updatePersonal((state) => ({
      ...state,
      history: [
        {
          mangaId: manga.id,
          chapterId: chapter.id,
          number: chapter.number,
          page: current.first,
          progress: pageProgress(current.last, chapter.pages.length),
          mode: current.mode,
          updatedAt: new Date().toISOString(),
        },
        ...state.history.filter((e) => e.mangaId !== manga.id),
      ].slice(0, 200),
    }));
  }, [
    manga.id,
    chapter.id,
    chapter.number,
    chapter.pages.length,
    updatePersonal,
  ]);
  const onPageChange = useCallback(
    (first: number, last: number) => {
      progress.current = { first, last, mode: progress.current.mode };
      setView((current) =>
        current.first === first && current.last === last
          ? current
          : { first, last },
      );
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(save, 400);
    },
    [save],
  );

  const reveal = useCallback(() => {
    setControls(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      if (
        !panelOpen.current &&
        !hovering.current &&
        !busyRef.current &&
        !root.current
          ?.querySelector("[data-reader-controls]")
          ?.contains(document.activeElement)
      )
        setControls(false);
    }, 2600);
  }, []);
  const onBusyChange = useCallback(
    (value: boolean) => {
      busyRef.current = value;
      setBusy(value);
      if (
        value &&
        !root.current
          ?.querySelector("[data-reader-controls]")
          ?.contains(document.activeElement)
      )
        setControls(false);
      else reveal();
    },
    [reveal],
  );

  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const initialHide = setTimeout(reveal, 0);
    const flush = () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      save();
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHidden);
    const element = root.current;
    const onFullscreen = () =>
      setFullscreen(document.fullscreenElement === element);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      clearTimeout(initialHide);
      flush();
      if (hideTimer.current) clearTimeout(hideTimer.current);
      document.body.style.overflow = overflow;
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHidden);
      document.removeEventListener("fullscreenchange", onFullscreen);
      if (document.fullscreenElement === element)
        void document.exitFullscreen().catch(() => {});
    };
  }, [reveal, save]);

  useEffect(() => {
    if (settingsOpen) dialog.current?.showModal();
    else dialog.current?.close();
  }, [settingsOpen]);

  function closeSettings() {
    panelOpen.current = false;
    setSettingsOpen(false);
    reveal();
    settingsButton.current?.focus();
  }
  const updateSettings = useCallback((values: Partial<ReaderSettings>) => {
    if (values.mode) progress.current.mode = values.mode;
    updatePersonal((state) => ({
      ...state,
      settings: { ...state.settings, ...values },
    }));
    busyRef.current = false;
    setBusy(false);
    reveal();
  }, [updatePersonal, reveal]);
  const fallbackToScroll = useCallback(() => updateSettings({ mode: "scroll" }), [updateSettings]);
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement === root.current)
        await document.exitFullscreen();
      else await root.current?.requestFullscreen();
      setNotice("");
    } catch {
      setNotice(
        "Trình duyệt không hỗ trợ toàn màn hình. Bạn vẫn có thể đọc trong toàn bộ cửa sổ.",
      );
    }
    reveal();
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab") reveal();
      if (event.key === "Escape") {
        reveal();
        if (document.fullscreenElement)
          void document.exitFullscreen().catch(() => {});
        return;
      }
      if (
        panelOpen.current ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        (event.target instanceof Element &&
          event.target.closest(
            "input, select, textarea, button, a, [contenteditable=true]",
          ))
      )
        return;
      const delta = pageArrow(event.key, settings.direction);
      if (delta) {
        event.preventDefault();
        content.current?.turn(delta);
      } else if (event.key === "Home" || event.key === "End") {
        event.preventDefault();
        content.current?.goTo(event.key === "Home" ? 1 : chapter.pages.length);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [settings.direction, chapter.pages.length, reveal]);

  const chapterEnd = (
    <div className="mr-chapter-end">
      <span>Hết chương {chapter.number}</span>
      <Link href={next ? chapterHref(manga.id, next.id) : mangaHref(manga)}>
        {next ? `Đọc chương ${next.number}` : "Về trang truyện"}
        <ChevronRight size={16} />
      </Link>
    </div>
  );

  return (
    <div
      ref={root}
      className={`manga-reader mr-theme-${settings.theme} ${controls ? "mr-controls-visible" : ""}`}
      onPointerMove={(event) => {
        if (event.pointerType === "mouse" && !event.buttons && !busyRef.current)
          reveal();
      }}
      onPointerDown={(event) => {
        if (event.pointerType !== "mouse" && !busyRef.current) reveal();
      }}
      onFocusCapture={reveal}
      onScrollCapture={() => {
        if (
          !panelOpen.current &&
          !root.current
            ?.querySelector("[data-reader-controls]")
            ?.contains(document.activeElement)
        )
          setControls(false);
      }}
    >
      <div className="mr-controls" data-reader-controls inert={!controls}>
        <nav
          className="mr-toolbar"
          aria-label="Điều khiển trình đọc"
          onPointerEnter={() => {
            hovering.current = true;
          }}
          onPointerLeave={() => {
            hovering.current = false;
            reveal();
          }}
          onBlur={() => reveal()}
        >
          <Link
            className="mr-icon"
            href={mangaHref(manga)}
            title="Về trang truyện"
            aria-label="Về trang truyện"
          >
            <ArrowLeft size={20} />
          </Link>
          <span className="mr-series-name" title={manga.title}>
            {manga.title}
          </span>
          <div className="mr-chapter-controls">
            <button
              type="button"
              className="mr-icon"
              disabled={!previous}
              aria-label="Chương trước"
              title="Chương trước"
              onClick={() =>
                previous && router.push(chapterHref(manga.id, previous.id))
              }
            >
              <ChevronLeft size={19} />
            </button>
            <select
              aria-label="Chọn chương"
              value={chapter.id}
              onChange={(e) =>
                router.push(chapterHref(manga.id, e.target.value))
              }
            >
              {sorted.map((c) => (
                <option key={c.id} value={c.id}>
                  Chương {c.number}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="mr-icon"
              disabled={!next}
              aria-label="Chương sau"
              title="Chương sau"
              onClick={() =>
                next && router.push(chapterHref(manga.id, next.id))
              }
            >
              <ChevronRight size={19} />
            </button>
          </div>
          <button
            type="button"
            className="mr-icon"
            title={
              settings.mode === "book"
                ? "Chuyển sang cuộn dọc"
                : "Chuyển sang lật trang"
            }
            aria-label={
              settings.mode === "book"
                ? "Chuyển sang cuộn dọc"
                : "Chuyển sang lật trang"
            }
            onClick={() =>
              updateSettings({
                mode: settings.mode === "book" ? "scroll" : "book",
              })
            }
          >
            {settings.mode === "book" ? (
              <Rows3 size={19} />
            ) : (
              <BookOpen size={19} />
            )}
          </button>
          <button
            type="button"
            className="mr-icon"
            aria-label={fullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
            title={fullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
            onClick={toggleFullscreen}
          >
            {fullscreen ? <Minimize2 size={19} /> : <Maximize2 size={19} />}
          </button>
          <button
            ref={settingsButton}
            type="button"
            className="mr-icon"
            aria-label="Cài đặt đọc"
            title="Cài đặt đọc"
            aria-haspopup="dialog"
            aria-expanded={settingsOpen}
            aria-controls="reader-settings"
            onClick={() => {
              panelOpen.current = true;
              setSettingsOpen(true);
              reveal();
            }}
          >
            <Settings2 size={19} />
          </button>
        </nav>
        <nav
          className="mr-page-controls"
          aria-label="Điều hướng trang"
          onPointerEnter={() => {
            hovering.current = true;
          }}
          onPointerLeave={() => {
            hovering.current = false;
            reveal();
          }}
        >
          <button
            type="button"
            className="mr-icon"
            disabled={busy || (rtl ? atEnd : view.first === 1)}
            title={rtl ? "Trang tiếp theo" : "Trang trước"}
            aria-label={rtl ? "Trang tiếp theo" : "Trang trước"}
            onClick={() => content.current?.turn(rtl ? 1 : -1)}
          >
            <ChevronLeft size={20} />
          </button>
          <label className="mr-page-picker">
            <span className="sr-only">Chọn trang</span>
            <select
              value={view.first}
              disabled={busy}
              onChange={(e) => content.current?.goTo(Number(e.target.value))}
            >
              {chapter.pages.map((_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
            <span>
              {view.last !== view.first ? `–${view.last} ` : ""}/{" "}
              {chapter.pages.length}
            </span>
          </label>
          <button
            type="button"
            className="mr-icon"
            disabled={busy || (rtl ? view.first === 1 : atEnd)}
            title={rtl ? "Trang trước" : "Trang tiếp theo"}
            aria-label={rtl ? "Trang trước" : "Trang tiếp theo"}
            onClick={() => content.current?.turn(rtl ? -1 : 1)}
          >
            <ChevronRight size={20} />
          </button>
        </nav>
      </div>
      <main id="main-content" className="mr-reading-area" tabIndex={-1}>
        {settings.mode === "book" ? (
          <BookReader
            ref={content}
            pages={chapter.pages}
            title={manga.title}
            settings={settings}
            initialPage={view.first}
            onPageChange={onPageChange}
            onBusyChange={onBusyChange}
            onFallback={fallbackToScroll}
          />
        ) : (
          <VerticalReader
            ref={content}
            pages={chapter.pages}
            title={manga.title}
            settings={settings}
            initialPage={view.first}
            onPageChange={onPageChange}
          >
            {chapterEnd}
          </VerticalReader>
        )}
      </main>
      {settings.mode === "book" && atEnd && !busy && (
        <div className="mr-end-action">{chapterEnd}</div>
      )}
      <span
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        Trang {view.first}
        {view.last !== view.first ? ` đến ${view.last}` : ""} trên{" "}
        {chapter.pages.length}
      </span>
      <p id="reader-help" className="sr-only">
        Kéo mép hoặc góc trang để lật. Đọc{" "}
        {rtl ? "phải sang trái" : "trái sang phải"}. Dùng phím mũi tên để chuyển
        trang, Tab để hiện điều khiển, Escape để thoát toàn màn hình.
      </p>
      {notice && (
        <div className="mr-notice" role="status">
          {notice}
          <button
            className="mr-icon"
            aria-label="Đóng thông báo"
            onClick={() => setNotice("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        id="reader-settings"
        className="mr-settings-dialog"
        aria-labelledby="reader-settings-title"
        onCancel={closeSettings}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeSettings();
        }}
      >
        <div className="mr-settings-inner">
          <header>
            <h2 id="reader-settings-title">Cài đặt đọc</h2>
            <button
              type="button"
              className="mr-icon"
              aria-label="Đóng cài đặt"
              onClick={closeSettings}
            >
              <X size={20} />
            </button>
          </header>
          <ReaderPreferences settings={settings} onChange={updateSettings} />
          <p className="mr-help">
            Kéo góc trang để lật · Chạm để hiện điều khiển.
            <br />
            Mũi tên: chuyển trang · Escape: thoát toàn màn hình.
          </p>

        </div>
      </dialog>
    </div>
  );
}
