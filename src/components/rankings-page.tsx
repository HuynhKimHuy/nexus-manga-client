"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRight, Eye, Star, TrendingUp } from "lucide-react";
import { compactNumber, mangaHref, statusLabels } from "@/lib/types";
import { useCatalog } from "./providers";
import { CatalogBoundary, Cover, EmptyState, Rating } from "./ui";

export function RankingsPage() {
  const { mangas } = useCatalog();
  const [sort, setSort] = useState<"views" | "rating">("views");
  const sorted = useMemo(() => [...mangas].sort(
    (a, b) => b[sort] - a[sort] || b.views - a.views,
  ), [mangas, sort]);
  return (
    <div className="container inner-page">
      <div className="breadcrumb">
        <Link href="/">Trang chủ</Link>
        <span>/</span>
        <span>Bảng xếp hạng</span>
      </div>
      <div className="page-heading">
        <div>
          <span className="eyebrow">NHỮNG CÂU CHUYỆN ĐƯỢC YÊU MẾN</span>
          <h1>Bảng xếp hạng</h1>
          <p>Khám phá những bộ truyện đang được cộng đồng yêu thích.</p>
        </div>
        <TrendingUp size={35} strokeWidth={1.2} />
      </div>
      <div
        className="tabs ranking-tabs"
        role="tablist"
        aria-label="Xếp hạng theo"
      >
        <button
          role="tab"
          aria-selected={sort === "views"}
          className={sort === "views" ? "active" : ""}
          onClick={() => setSort("views")}
        >
          <Eye size={17} />
          Đọc nhiều nhất
        </button>
        <button
          role="tab"
          aria-selected={sort === "rating"}
          className={sort === "rating" ? "active" : ""}
          onClick={() => setSort("rating")}
        >
          <Star size={17} />
          Đánh giá cao nhất
        </button>
      </div>
      <CatalogBoundary>
        {sorted.length === 0 ? (
          <EmptyState title="Chưa có dữ liệu xếp hạng" />
        ) : (
          <div className="full-ranking-list">
            {sorted.map((manga, index) => (
              <Link
                key={manga.id}
                href={mangaHref(manga)}
                className="full-ranking-row"
              >
                <span className={`rank-number rank-${index + 1}`}>
                  {String(index + 1).padStart(2, "0")}
                </span>
                <Cover manga={manga} />
                <div className="full-rank-info">
                  <span className="eyebrow">
                    {manga.genres.slice(0, 2).join(" / ") ||
                      statusLabels[manga.status]}
                  </span>
                  <h2>{manga.title}</h2>
                  <p>{manga.author}</p>
                </div>
                <div className="full-rank-stats">
                  <Rating value={manga.rating} />
                  <span>
                    <Eye size={15} />
                    {compactNumber(manga.views)}
                  </span>
                </div>
                <ArrowUpRight size={21} />
              </Link>
            ))}
          </div>
        )}
      </CatalogBoundary>
    </div>
  );
}
