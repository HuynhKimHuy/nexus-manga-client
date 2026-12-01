"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Flame,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { compactNumber, mangaHref } from "@/lib/types";
import { useApp } from "./providers";
import {
  CatalogBoundary,
  Cover,
  EmptyState,
  MangaCard,
  Rating,
  RelativeTime,
  SectionHeading,
} from "./ui";

export function HomePage() {
  const { mangas, personal } = useApp();
  const [slide, setSlide] = useState(0);
  const [rankBy, setRankBy] = useState<"views" | "rating">("views");
  const featured = mangas.slice(0, 3);
  const manga = featured[slide % (featured.length || 1)];
  const recent = [...mangas]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 6);
  const ranked = [...mangas].sort((a, b) => b[rankBy] - a[rankBy]).slice(0, 5);
  const continued = personal.history.find((entry) =>
    mangas.some((item) => item.id === entry.mangaId),
  );
  const continuedManga = mangas.find((item) => item.id === continued?.mangaId);
  const genres = [...new Set(mangas.flatMap((item) => item.genres))];

  return (
    <CatalogBoundary>
      <div className="container home-page">
        <div className="home-eyebrow">
          <span>
            <span className="small-square" /> KHÔNG NGỪNG KHÁM PHÁ
          </span>
          <span>Mỗi trang truyện, một thế giới mới.</span>
        </div>
        {!manga ? (
          <EmptyState
            title="Những câu chuyện đang trên đường đến"
            description="Chưa có truyện trong danh sách. Hãy quay lại sau nhé."
          />
        ) : (
          <section className="feature-hero" aria-label="Truyện nổi bật">
            <Image
              className="hero-image"
              key={`${manga.id}-image`}
              src={manga.cover || "/images/cover-placeholder.svg"}
              alt={`Hình minh họa ${manga.title}`}
              width={900}
              height={600}
              unoptimized
              preload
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
            <div className="hero-pagination">
              <span className="hero-counter">
                0{(slide % featured.length) + 1}
                <span> / 0{featured.length}</span>
              </span>
              <div className="hero-dots">
                {featured.map((item, index) => (
                  <button
                    key={item.id}
                    aria-label={`Truyện nổi bật ${index + 1}: ${item.title}`}
                    aria-pressed={slide % featured.length === index}
                    className={
                      slide % featured.length === index ? "active" : ""
                    }
                    onClick={() => setSlide(index)}
                  />
                ))}
              </div>
              <div className="hero-arrows">
                <button
                  aria-label="Truyện nổi bật trước"
                  title="Truyện trước"
                  onClick={() =>
                    setSlide((slide + featured.length - 1) % featured.length)
                  }
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  aria-label="Truyện nổi bật tiếp theo"
                  title="Truyện tiếp theo"
                  onClick={() => setSlide((slide + 1) % featured.length)}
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
            <section className="home-section recommendations">
              <SectionHeading
                title="Có thể bạn sẽ thích"
                subtitle="Những câu chuyện xứng đáng có trong thư viện của bạn."
                href="/browse?sort=rating"
              />
              <div className="manga-grid">
                {[...mangas.slice(1), ...mangas.slice(0, 1)]
                  .slice(0, 6)
                  .map((item, index) => (
                    <MangaCard key={item.id} manga={item} index={index} />
                  ))}
              </div>
            </section>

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

        {genres.length > 0 && (
          <section className="genre-section">
            <div>
              <span className="eyebrow">TÌM THẾ GIỚI CỦA RIÊNG BẠN</span>
              <h2>Hôm nay bạn muốn đọc gì?</h2>
            </div>
            <div className="genre-links">
              {genres.slice(0, 10).map((genre) => (
                <Link
                  href={`/browse?genre=${encodeURIComponent(genre)}`}
                  key={genre}
                >
                  {genre}
                  <ArrowUpRightIcon />
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </CatalogBoundary>
  );
}

function ArrowUpRightIcon() {
  return <ArrowRight size={14} className="genre-arrow" />;
}
