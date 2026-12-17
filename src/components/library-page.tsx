"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  Clock3,
  MoreHorizontal,
  Search,
  Trash2,
} from "lucide-react";
import { chapterHref, mangaHref } from "@/lib/types";
import { useCatalog, usePersonal } from "./providers";
import { AccountLayout } from "./account-layout";
import { CatalogBoundary, Cover, EmptyState, RelativeTime } from "./ui";
import { Modal } from "./modal";

export function LibraryPage() {
  const params = useSearchParams();
  return (
    <LibraryContent
      key={params.get("tab")}
      historyView={params.get("tab") === "history"}
      initialTab={params.get("tab") === "completed" ? "completed" : "following"}
    />
  );
}

function LibraryContent({
  historyView,
  initialTab,
}: {
  historyView: boolean;
  initialTab: "following" | "completed";
}) {
  const { mangas } = useCatalog();
  const { personal, updatePersonal, toggleFollow } = usePersonal();
  const [tab, setTab] = useState(initialTab);
  const [query, setQuery] = useState("");
  const [clearOpen, setClearOpen] = useState(false);
  const ids = historyView
    ? personal.history.map((entry) => entry.mangaId)
    : tab === "completed"
      ? personal.completed
      : personal.following.filter((id) => !personal.completed.includes(id));
  const followedCount = personal.following.filter(
    (id) => !personal.completed.includes(id),
  ).length;
  const results = ids
    .map((id) => mangas.find((manga) => manga.id === id))
    .filter(
      (manga) =>
        manga !== undefined &&
        (!query ||
          manga.title
            .toLocaleLowerCase("vi")
            .includes(query.toLocaleLowerCase("vi"))),
    );
  const lastRead = personal.history.find((entry) =>
    mangas.some((manga) => manga.id === entry.mangaId),
  );
  const continueManga = mangas.find((manga) => manga.id === lastRead?.mangaId);

  return (
    <AccountLayout active={historyView ? "history" : "library"}>
      <div className="page-heading account-heading">
        <div>
          <span className="eyebrow">NHỮNG TRANG TRUYỆN QUEN THUỘC</span>
          <h1>{historyView ? "Lịch sử đọc" : "Thư viện của tôi"}</h1>
          <p>
            {historyView
              ? "Trở lại những câu chuyện bạn đã ghé qua."
              : "Mọi câu chuyện yêu thích, ở cùng một nơi."}
          </p>
        </div>
        <BookOpen size={28} strokeWidth={1.3} />
      </div>
      {!historyView && lastRead && continueManga && (
        <section className="library-continue">
          <Cover manga={continueManga} />
          <div>
            <span className="eyebrow">TIẾP TỤC ĐỌC</span>
            <h2>{continueManga.title}</h2>
            <p>
              Chương {lastRead.number}
              <span>·</span>
              {lastRead.progress}% đã đọc
            </p>
            <div className="progress-track">
              <span style={{ width: `${lastRead.progress}%` }} />
            </div>
          </div>
          <Link
            className="button primary"
            href={chapterHref(lastRead.mangaId, lastRead.chapterId)}
          >
            Đọc tiếp
            <ArrowRight size={16} />
          </Link>
        </section>
      )}
      <div className="library-toolbar">
        {historyView ? (
          <span className="history-count">
            {personal.history.length} truyện đã đọc
          </span>
        ) : (
          <div className="tabs" role="tablist" aria-label="Danh sách thư viện">
            <button
              className={tab === "following" ? "active" : ""}
              role="tab"
              aria-selected={tab === "following"}
              onClick={() => setTab("following")}
            >
              Đang theo dõi<span>{followedCount}</span>
            </button>
            <button
              className={tab === "completed" ? "active" : ""}
              role="tab"
              aria-selected={tab === "completed"}
              onClick={() => setTab("completed")}
            >
              Đã đọc xong<span>{personal.completed.length}</span>
            </button>
          </div>
        )}
        {historyView && personal.history.length > 0 && (
          <button className="text-button" onClick={() => setClearOpen(true)}>
            <Trash2 size={14} />
            Xóa lịch sử
          </button>
        )}
      </div>
      {ids.length > 0 && (
        <label className="library-search chapter-search">
          <Search size={16} />
          <input
            aria-label="Tìm trong thư viện"
            placeholder="Tìm trong những câu chuyện của bạn..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      )}
      <CatalogBoundary>
        {results.length ? (
          <div className="library-list">
            {results.map((manga) => {
              if (!manga) return null;
              const entry = personal.history.find(
                (item) => item.mangaId === manga.id,
              );
              const href = entry
                ? chapterHref(manga.id, entry.chapterId)
                : mangaHref(manga);
              return (
                <article key={manga.id} className="library-row">
                  <Link
                    href={mangaHref(manga)}
                    tabIndex={-1}
                    aria-hidden="true"
                  >
                    <Cover manga={manga} />
                  </Link>
                  <div className="library-row-info">
                    <h2>
                      <Link href={mangaHref(manga)}>{manga.title}</Link>
                    </h2>
                    <Link className="library-chapter" href={href}>
                      {entry
                        ? `Đọc tiếp: Chương ${entry.number}`
                        : "Bắt đầu câu chuyện"}
                      <ChevronRight size={12} />
                    </Link>
                    <span className="library-row-time">
                      <Clock3 size={11} />
                      <RelativeTime
                        date={
                          historyView && entry
                            ? entry.updatedAt
                            : manga.updatedAt
                        }
                      />
                    </span>
                  </div>
                  {entry && (
                    <div className="library-progress">
                      <span>{entry.progress}%</span>
                      <div className="progress-track">
                        <span style={{ width: `${entry.progress}%` }} />
                      </div>
                    </div>
                  )}
                  <Link
                    href={href}
                    className="icon-button library-read"
                    title={`Đọc ${manga.title}`}
                    aria-label={`Đọc ${manga.title}`}
                  >
                    <ArrowRight size={18} />
                  </Link>
                  <details className="item-menu">
                    <summary
                      className="icon-button"
                      title={`Tùy chọn ${manga.title}`}
                      aria-label={`Tùy chọn ${manga.title}`}
                    >
                      <MoreHorizontal size={20} />
                    </summary>
                    <div>
                      {!historyView && (
                        <button
                          onClick={(event) => {
                            updatePersonal((current) => ({
                              ...current,
                              completed: current.completed.includes(manga.id)
                                ? current.completed.filter(
                                    (id) => id !== manga.id,
                                  )
                                : [...current.completed, manga.id],
                            }));
                            event.currentTarget
                              .closest("details")
                              ?.removeAttribute("open");
                          }}
                        >
                          <Check size={15} />
                          {personal.completed.includes(manga.id)
                            ? "Đánh dấu chưa đọc xong"
                            : "Đánh dấu đã đọc xong"}
                        </button>
                      )}
                      <button
                        onClick={() => {
                          if (historyView)
                            updatePersonal((current) => ({
                              ...current,
                              history: current.history.filter(
                                (item) => item.mangaId !== manga.id,
                              ),
                            }));
                          else {
                            toggleFollow(manga.id);
                            updatePersonal((current) => ({
                              ...current,
                              completed: current.completed.filter(
                                (id) => id !== manga.id,
                              ),
                            }));
                          }
                        }}
                      >
                        <Trash2 size={15} />
                        {historyView ? "Xóa khỏi lịch sử" : "Bỏ theo dõi"}
                      </button>
                    </div>
                  </details>
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title={
              query
                ? "Chưa tìm thấy truyện phù hợp"
                : historyView
                  ? "Hành trình của bạn bắt đầu từ đây"
                  : tab === "completed"
                    ? "Chưa có câu chuyện nào khép lại"
                    : "Thư viện đang chờ câu chuyện đầu tiên"
            }
            description={
              query
                ? "Thử tìm bằng một tên truyện khác."
                : historyView
                  ? "Những truyện bạn đọc sẽ xuất hiện ở đây."
                  : tab === "completed"
                    ? "Những truyện được đánh dấu đã đọc xong sẽ ở đây."
                    : "Theo dõi một bộ truyện bạn thích và quay lại bất cứ lúc nào."
            }
            action="Khám phá manga"
            href="/browse"
          />
        )}
      </CatalogBoundary>
      {clearOpen && (
        <Modal title="Xóa lịch sử đọc?" onClose={() => setClearOpen(false)}>
          <p className="modal-description">
            Lịch sử và tiến độ đọc trên trình duyệt này sẽ được xóa. Truyện đang
            theo dõi vẫn được giữ lại.
          </p>
          <div className="modal-actions">
            <button
              className="button secondary"
              onClick={() => setClearOpen(false)}
            >
              Hủy
            </button>
            <button
              className="button primary"
              onClick={() => {
                updatePersonal((current) => ({ ...current, history: [] }));
                setClearOpen(false);
              }}
            >
              <Trash2 size={16} />
              Xóa lịch sử
            </button>
          </div>
        </Modal>
      )}
    </AccountLayout>
  );
}
