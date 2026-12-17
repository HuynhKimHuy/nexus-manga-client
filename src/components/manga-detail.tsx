"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowDownWideNarrow,
  ArrowRight,
  BookOpen,
  Bookmark,
  Check,
  ChevronRight,
  Eye,
  Search,
  Share2,
  Star,
} from "lucide-react";
import { comicTypeLabels } from "@/lib/comic-types.mjs";
import { chapterHref, compactNumber, statusLabels } from "@/lib/types";
import type { Chapter } from "@/lib/types";
import { useCatalog, usePersonal, useToast, useChapters } from "./providers";
import {
  CatalogBoundary,
  Cover,
  EmptyState,
  MangaCard,
  RelativeTime,
  SectionHeading,
} from "./ui";

type InitialChapters = { data: Chapter[]; error?: string };

export function MangaDetail({ id, initialChapters }: { id: string; initialChapters?: InitialChapters }) {
  const { mangas } = useCatalog();
  const manga = mangas.find((item) => item.id === id);
  return (
    <CatalogBoundary>
      {manga ? (
        <DetailContent key={id} id={id} initialChapters={initialChapters} />
      ) : (
        <div className="container">
          <EmptyState
            title="Không tìm thấy truyện"
            description="Truyện này có thể đã được chuyển hoặc không còn trong danh sách."
            action="Khám phá truyện khác"
            href="/browse"
          />
        </div>
      )}
    </CatalogBoundary>
  );
}

function DetailContent({ id, initialChapters }: { id: string; initialChapters?: InitialChapters }) {
  const { mangas, comicTypes } = useCatalog();
  const { personal, toggleFollow } = usePersonal();
  const toast = useToast();
  const { chapters, loading, error, retry } = useChapters(id, undefined, initialChapters);
  const [chapterQuery, setChapterQuery] = useState("");
  const [ascending, setAscending] = useState(false);
  const [limit, setLimit] = useState(20);
  const manga = mangas.find((item) => item.id === id)!;
  const following = personal.following.includes(id);
  const history = personal.history.find((entry) => entry.mangaId === id);
  const firstChapter = [...chapters].sort((a, b) => a.number - b.number)[0];
  const continuing = chapters.find(
    (chapter) => chapter.id === history?.chapterId,
  );
  const filtered = chapters
    .filter(
      (chapter) =>
        !chapterQuery ||
        `${chapter.number} ${chapter.title || ""}`
          .toLocaleLowerCase("vi")
          .includes(chapterQuery.toLocaleLowerCase("vi")),
    )
    .sort((a, b) => (ascending ? a.number - b.number : b.number - a.number));
  const related = mangas
    .filter((item) => item.id !== id)
    .sort(
      (a, b) =>
        b.genres.filter((genre) => manga.genres.includes(genre)).length -
        a.genres.filter((genre) => manga.genres.includes(genre)).length,
    )
    .slice(0, 6);

  async function share() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast("Đã sao chép liên kết truyện.");
    } catch {
      toast("Không thể sao chép liên kết trong trình duyệt này.");
    }
  }

  return (
    <div className="container inner-page detail-page">
      <div className="breadcrumb">
        <Link href="/">Trang chủ</Link>
        <ChevronRight size={12} />
        <Link href="/browse">Truyện</Link>
        <ChevronRight size={12} />
        <span>{manga.title}</span>
      </div>
      <section className="detail-overview">
        <Cover manga={manga} className="detail-cover" priority />
        <div className="detail-info">
          <span className="eyebrow">
            {comicTypes.find((type) => type.value === manga.comicType)?.label ?? comicTypeLabels[manga.comicType]} {manga.year && ` / ${manga.year}`}
          </span>
          <h1>{manga.title}</h1>
          {manga.alternateTitle && (
            <p className="alternate-title">{manga.alternateTitle}</p>
          )}
          <div className="detail-stats">
            <span className="detail-rating">
              <Star size={18} fill="currentColor" />
              <strong>{manga.rating.toFixed(1)}</strong>
              <span>/ 5</span>
            </span>
            <span className="stat-divider" />
            <span>
              <Eye size={16} />
              {compactNumber(manga.views)} lượt đọc
            </span>
            <span className="stat-divider" />
            <span className={`status-indicator ${manga.status}`}>
              <i />
              {statusLabels[manga.status]}
            </span>
          </div>
          <dl className="metadata">
            <div><dt>Loại truyện</dt><dd><Link href={`/browse?comicType=${manga.comicType}`}>{comicTypes.find((type) => type.value === manga.comicType)?.label ?? comicTypeLabels[manga.comicType]}</Link></dd></div>
            <div>
              <dt>Tác giả</dt>
              <dd>{manga.author || "Đang cập nhật"}</dd>
            </div>
            <div>
              <dt>Thể loại</dt>
              <dd className="detail-genres">
                {manga.genres.length
                  ? manga.genres.map((genre) => (
                      <Link
                        href={`/browse?genre=${encodeURIComponent(genre)}`}
                        key={genre}
                      >
                        {genre}
                      </Link>
                    ))
                  : "Đang cập nhật"}
              </dd>
            </div>
            {manga.year && (
              <div>
                <dt>Năm phát hành</dt>
                <dd>{manga.year}</dd>
              </div>
            )}
          </dl>
          <div className="detail-actions">
            {firstChapter ? (
              <Link
                className="button primary"
                href={chapterHref(id, continuing?.id || firstChapter.id)}
              >
                <BookOpen size={17} />
                {continuing
                  ? `Đọc tiếp chương ${continuing.number}`
                  : "Đọc từ đầu"}
                <ArrowRight size={16} />
              </Link>
            ) : (
              <button className="button primary" disabled>
                <BookOpen size={17} />
                {loading ? "Đang tải chương..." : "Chưa có chương"}
              </button>
            )}
            <button
              className={`button ${following ? "following" : "secondary"}`}
              onClick={() => toggleFollow(id)}
              aria-pressed={following}
            >
              {following ? <Check size={17} /> : <Bookmark size={17} />}
              {following ? "Đang theo dõi" : "Theo dõi"}
            </button>
            <button
              className="button square secondary"
              onClick={share}
              title="Sao chép liên kết truyện"
              aria-label="Chia sẻ truyện"
            >
              <Share2 size={17} />
            </button>
          </div>
          <span className="detail-updated">
            Cập nhật <RelativeTime date={manga.updatedAt} />
          </span>
        </div>
      </section>
      <div className="detail-content">
        <section className="synopsis">
          <SectionHeading title="Về câu chuyện" />
          <p>
            {manga.description || "Nội dung giới thiệu đang được cập nhật."}
          </p>
        </section>
        <section className="chapter-section">
          <div className="section-heading">
            <div className="chapter-title">
              <h2>Danh sách chương</h2>
              <span className="count-badge">{chapters.length}</span>
            </div>
            <button
              className="button secondary small"
              onClick={() => setAscending(!ascending)}
            >
              <ArrowDownWideNarrow size={15} />
              {ascending ? "Cũ nhất" : "Mới nhất"}
            </button>
          </div>
          <label className="chapter-search">
            <Search size={16} />
            <input
              aria-label="Tìm chương"
              placeholder="Tìm số chương hoặc tên chương..."
              value={chapterQuery}
              onChange={(event) => {
                setChapterQuery(event.target.value);
                setLimit(20);
              }}
            />
          </label>
          {loading ? (
            <div
              className="chapter-skeleton"
              role="status"
              aria-label="Đang tải danh sách chương"
            >
              {[1, 2, 3, 4, 5].map((item) => (
                <div key={item} className="skeleton skeleton-chapter" />
              ))}
            </div>
          ) : error ? (
            <EmptyState
              error
              title="Không thể tải chương"
              description={error}
              action="Thử lại"
              onAction={retry}
            />
          ) : filtered.length ? (
            <>
              <div className="chapter-list">
                {filtered.slice(0, limit).map((chapter) => (
                  <Link
                    href={chapterHref(id, chapter.id)}
                    className={`chapter-row ${history?.chapterId === chapter.id ? "last-read" : ""}`}
                    key={chapter.id}
                  >
                    <BookOpen size={17} />
                    <span>
                      <strong>Chương {chapter.number}</strong>
                      {chapter.title && (
                        <span className="chapter-name">{chapter.title}</span>
                      )}
                      {history?.chapterId === chapter.id && (
                        <span className="reading-badge">Đang đọc</span>
                      )}
                    </span>
                    <RelativeTime date={chapter.updatedAt} />
                    <ChevronRight size={15} />
                  </Link>
                ))}
              </div>
              {filtered.length > limit && (
                <button
                  className="load-more"
                  onClick={() => setLimit(limit + 20)}
                >
                  Xem thêm {Math.min(20, filtered.length - limit)} chương
                  <ArrowDownWideNarrow size={15} />
                </button>
              )}
            </>
          ) : (
            <EmptyState
              title={
                chapterQuery
                  ? "Không tìm thấy chương"
                  : "Chương mới đang được chuẩn bị"
              }
              description={
                chapterQuery
                  ? "Thử tìm bằng một số chương khác."
                  : "Hãy theo dõi truyện để lưu vào thư viện của bạn."
              }
            />
          )}
        </section>
      </div>
      {related.length > 0 && (
        <section className="home-section related-section">
          <SectionHeading title="Cùng khám phá thêm" href="/browse" />
          <div className="manga-grid">
            {related.map((item) => (
              <MangaCard manga={item} key={item.id} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
