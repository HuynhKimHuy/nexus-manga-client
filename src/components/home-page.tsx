"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Flame,
  Pause,
  Play,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { compactNumber, mangaHref } from "@/lib/types";
import { useCatalog, usePersonal } from "./providers";
import { useMotionActivity } from "./motion-activity";
import { ComicTypeShelves } from "./comic-types";
import holiday from "./christmas.module.css";
import {
  CatalogBoundary,
  Cover,
  EmptyState,
  Rating,
  RelativeTime,
  SectionHeading,
} from "./ui";

export function HomePage() {
  const { mangas } = useCatalog();
  const { personal } = usePersonal();
  const [slide, setSlide] = useState(0);
  const [direction, setDirection] = useState(1);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [paused, setPaused] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const reducedMotion = useReducedMotion();
  const { observe: observeHero, active: heroActive } = useMotionActivity();
  const [rankBy, setRankBy] = useState<"views" | "rating">("views");
  const featured = mangas.slice(0, 3);
  const activeSlide = slide % (featured.length || 1);
  const manga = featured[activeSlide];
  const canRotate = featured.length > 1;
  const autoplay = canRotate && !paused && !reducedMotion && heroActive;

  function goToSlide(index: number, nextDirection: number) {
    if (!canRotate) return;
    setDirection(nextDirection);
    setSlide((index + featured.length) % featured.length);
  }

  useEffect(() => {
    if (!autoplay || hovered || focused) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setDirection(1);
      setSlide((current) => (current + 1) % featured.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [autoplay, hovered, focused, featured.length, slide]);
  const recent = useMemo(() => [...mangas]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 6), [mangas]);
  const ranked = useMemo(() => [...mangas].sort((a, b) => b[rankBy] - a[rankBy]).slice(0, 5), [mangas, rankBy]);
  const continued = personal.history.find((entry) =>
    mangas.some((item) => item.id === entry.mangaId),
  );
  const continuedManga = mangas.find((item) => item.id === continued?.mangaId);

  return (
    <CatalogBoundary>
      <div className="container home-page">
        <div className={holiday.welcome}>
          <p>
            {personal.profile.name !== "manga_reader"
              ? `Chào ${personal.profile.name}, mừng bạn đến với Nexus Manga!`
              : personal.history.length > 0
                ? "Mừng bạn trở lại với Nexus Manga!"
                : "Chào mừng bạn đến với Nexus Manga!"}
          </p>
          <span>Hôm nay bạn muốn khám phá câu chuyện nào?</span>
        </div>
        {!manga ? (
          <EmptyState
            title="Những câu chuyện đang trên đường đến"
            description="Chưa có truyện trong danh sách. Hãy quay lại sau nhé."
          />
        ) : (
          <section
            ref={observeHero}
            className="feature-hero"
            aria-label="Truyện nổi bật"
            aria-roledescription="trình chiếu"
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse") setHovered(true);
            }}
            onPointerLeave={(event) => {
              if (event.pointerType === "mouse") setHovered(false);
            }}
            onFocusCapture={() => setFocused(true)}
            onBlurCapture={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
            }}
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              event.preventDefault();
              const delta = event.key === "ArrowRight" ? 1 : -1;
              goToSlide(activeSlide + delta, delta);
            }}
            onTouchStart={(event) => {
              const touch = event.touches[0];
              touchStart.current = { x: touch.clientX, y: touch.clientY };
            }}
            onTouchCancel={() => { touchStart.current = null; }}
            onTouchEnd={(event) => {
              const start = touchStart.current;
              touchStart.current = null;
              if (!start) return;
              const touch = event.changedTouches[0];
              const dx = touch.clientX - start.x;
              const dy = touch.clientY - start.y;
              if (Math.abs(dx) < 50 || Math.abs(dx) <= Math.abs(dy)) return;
              const delta = dx < 0 ? 1 : -1;
              goToSlide(activeSlide + delta, delta);
            }}
          >
            <div aria-live={autoplay ? "off" : "polite"} aria-atomic="true" className="hero-slides">
              {featured.map((manga, index) => (
                <motion.div
                  key={manga.id}
                  className="hero-slide"
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`${index + 1} / ${featured.length}: ${manga.title}`}
                  aria-hidden={index !== activeSlide}
                  inert={index !== activeSlide}
                  initial={false}
                  animate={{
                    opacity: index === activeSlide ? 1 : 0,
                    x: reducedMotion || index === activeSlide ? 0 : -direction * 32,
                  }}
                  transition={{ duration: reducedMotion ? 0 : 0.65, ease: [0.22, 1, 0.36, 1] }}
                  style={{ zIndex: index === activeSlide ? 1 : 0 }}
                >
                  <FeaturedImage
                    key={`${manga.id}-${manga.cover}`}
                    src={manga.cover}
                    title={manga.title}
                  />
                  <div className="hero-shade" />
                  <div className="hero-content" key={manga.id}>
                    <span className="hero-eyebrow">
                      <Flame size={14} /> TIÊU ĐIỂM TUẦN NÀY
                    </span>
                    <h1
                      className={manga.title.length > 25 ? "long-title" : undefined}
                    >
                      {manga.title}
                    </h1>
                    <div className="hero-meta">
                      <Rating value={manga.rating} />
                      <span className="meta-dot" />
                      <span>
                        {manga.genres.slice(0, 3).join(" · ") ||
                          manga.author ||
                          "Manga"}
                      </span>
                    </div>
                    <p>
                      {manga.description?.split(". ").slice(0, 2).join(". ") ||
                        `Khám phá ${manga.title}${manga.author ? ` của ${manga.author}` : ""}.`}
                    </p>
                    <div className="hero-buttons">
                      <Link href={mangaHref(manga)} className="button white">
                        <BookOpen size={17} />
                        Đọc ngay
                        <ArrowRight size={16} />
                      </Link>
                      <Link href={mangaHref(manga)} className="hero-detail-link">
                        Chi tiết truyện
                        <ArrowRight size={15} />
                      </Link>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
            <div className="hero-pagination">
              <span className="hero-counter">
                0{activeSlide + 1}
                <span> / 0{featured.length}</span>
              </span>
              <div className="hero-dots">
                {featured.map((item, index) => (
                  <button
                    key={item.id}
                    aria-label={`Truyện nổi bật ${index + 1}: ${item.title}`}
                    aria-pressed={activeSlide === index}
                    className={activeSlide === index ? "active" : ""}
                    onClick={() => goToSlide(index, index >= activeSlide ? 1 : -1)}
                  />
                ))}
              </div>
              <div className="hero-arrows">
                {canRotate && (
                  <button
                    type="button"
                    aria-label={autoplay ? "Tạm dừng chuyển banner" : "Tự động chuyển banner"}
                    title={autoplay ? "Tạm dừng" : "Tự động chuyển"}
                    onClick={() => setPaused((current) => !current)}
                    disabled={!!reducedMotion}
                  >
                    {autoplay ? <Pause size={14} /> : <Play size={14} />}
                  </button>
                )}
                <button
                  disabled={!canRotate}
                  aria-label="Truyện nổi bật trước"
                  title="Truyện trước"
                  onClick={() => goToSlide(activeSlide - 1, -1)}
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  disabled={!canRotate}
                  aria-label="Truyện nổi bật tiếp theo"
                  title="Truyện tiếp theo"
                  onClick={() => goToSlide(activeSlide + 1, 1)}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          </section>
        )}

        {continued && continuedManga && (
          <div className="continue-strip">
            <BookOpen size={21} />
            <div>
              <span>TIẾP TỤC HÀNH TRÌNH</span>
              <strong>
                {continuedManga.title}
                <span>Chương {continued.number}</span>
              </strong>
            </div>
            <Link
              href={`/read/${continued.mangaId}/${continued.chapterId}`}
              className="text-link"
            >
              Đọc tiếp
              <ArrowRight size={17} />
            </Link>
          </div>
        )}

        {mangas.length > 0 && (
          <>
            <div className="home-bottom-grid">
              <section className="updates-section">
                <SectionHeading
                  title="Mới cập nhật"
                  subtitle="Đừng bỏ lỡ chương mới nhất."
                  href="/browse?sort=updated"
                />
                <div className="updates-list">
                  {recent.map((item) => (
                    <article key={item.id} className="update-row">
                      <Link
                        href={mangaHref(item)}
                        tabIndex={-1}
                        aria-hidden="true"
                      >
                        <Cover manga={item} />
                      </Link>
                      <div className="update-info">
                        <h3>
                          <Link href={mangaHref(item)}>{item.title}</Link>
                        </h3>
                        <p>
                          {item.latestChapter
                            ? `Chương ${item.latestChapter}`
                            : item.author || "Manga"}
                        </p>
                        <span>
                          <Clock3 size={11} />
                          <RelativeTime date={item.updatedAt} />
                        </span>
                      </div>
                      <Link
                        className="update-arrow icon-button"
                        href={mangaHref(item)}
                        aria-label={`Đọc ${item.title}`}
                        title="Đọc truyện"
                      >
                        <ArrowRight size={17} />
                      </Link>
                    </article>
                  ))}
                </div>
                <Link className="updates-more" href="/browse?sort=updated">
                  Khám phá thêm truyện mới
                  <ArrowDown size={14} />
                </Link>
              </section>
              <section className="home-rankings">
                <SectionHeading title="Được đọc nhiều" href="/rankings" />
                <div
                  className="tabs small-tabs"
                  role="tablist"
                  aria-label="Xếp hạng"
                >
                  <button
                    role="tab"
                    aria-selected={rankBy === "views"}
                    className={rankBy === "views" ? "active" : ""}
                    onClick={() => setRankBy("views")}
                  >
                    <TrendingUp size={13} />
                    Lượt đọc
                  </button>
                  <button
                    role="tab"
                    aria-selected={rankBy === "rating"}
                    className={rankBy === "rating" ? "active" : ""}
                    onClick={() => setRankBy("rating")}
                  >
                    <Sparkles size={13} />
                    Đánh giá
                  </button>
                </div>
                <div className="ranking-list">
                  {ranked.map((item, index) => (
                    <Link
                      key={item.id}
                      href={mangaHref(item)}
                      className="ranking-row"
                    >
                      <span className={`rank-number rank-${index + 1}`}>
                        0{index + 1}
                      </span>
                      <Cover manga={item} />
                      <div>
                        <h3>{item.title}</h3>
                        <p>
                          {rankBy === "views"
                            ? `${compactNumber(item.views)} lượt đọc`
                            : `${item.rating.toFixed(1)} / 5 điểm`}
                        </p>
                      </div>
                      <TrendingUp size={14} className="rank-trend" />
                    </Link>
                  ))}
                </div>
              </section>
            </div>
          </>
        )}

        {mangas.length > 0 && <ComicTypeShelves />}
      </div>
    </CatalogBoundary>
  );
}

function FeaturedImage({ src, title }: { src: string | null; title: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return <div className="hero-image hero-image-fallback" aria-hidden="true" />;
  }

  return (
    <Image
      className="hero-image"
      src={src}
      alt={`Hình minh họa ${title}`}
      width={900}
      height={600}
      unoptimized
      loading="eager"
      fetchPriority="high"
      onError={() => setFailed(true)}
    />
  );
}
