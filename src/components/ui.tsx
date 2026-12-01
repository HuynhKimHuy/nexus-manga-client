"use client";

import Link from "next/link";
import Image from "next/image";
import { useState, useSyncExternalStore } from "react";
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  Check,
  CircleAlert,
  RefreshCw,
  Search,
  Star,
} from "lucide-react";
import type { Manga } from "@/lib/types";
import { mangaHref, relativeTime } from "@/lib/types";
import { useApp } from "./providers";

export function Cover({
  manga,
  className = "",
  priority = false,
}: {
  manga: Pick<Manga, "title" | "cover">;
  className?: string;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`cover ${className}`}>
      {manga.cover && !failed ? (
        <Image
          src={manga.cover}
          alt={`Bìa ${manga.title}`}
          fill
          sizes="(max-width: 520px) 45vw, (max-width: 960px) 28vw, 200px"
          unoptimized
          loading={priority ? "eager" : "lazy"}
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="cover-fallback">
          <BookOpen size={32} />
          <span>{manga.title}</span>
        </div>
      )}
    </div>
  );
}

export function Rating({ value }: { value: number }) {
  return (
    <span className="rating">
      <Star size={12} fill="currentColor" />
      {value.toFixed(1)}
    </span>
  );
}

const subscribeTime = () => () => {};
export function RelativeTime({ date }: { date: string }) {
  const hydrated = useSyncExternalStore(
    subscribeTime,
    () => true,
    () => false,
  );
  return (
    <time dateTime={date}>
      {hydrated
        ? relativeTime(date)
        : new Date(date).toLocaleDateString("vi-VN")}
    </time>
  );
}

export function MangaCard({ manga, index }: { manga: Manga; index?: number }) {
  const { personal, toggleFollow } = useApp();
  const following = personal.following.includes(manga.id);
  return (
    <article className="manga-card">
      <div className="card-art">
        <Link href={mangaHref(manga)} tabIndex={-1} aria-hidden="true">
          <Cover manga={manga} />
        </Link>
        <span className="cover-rating">
          <Star size={11} fill="currentColor" />
          {manga.rating.toFixed(1)}
        </span>
        {index !== undefined && index < 2 && (
          <span className="card-label">
            {index === 0 ? "NỔI BẬT" : "ĐƯỢC YÊU THÍCH"}
          </span>
        )}
        <button
          className={`card-bookmark ${following ? "is-following" : ""}`}
          onClick={() => toggleFollow(manga.id)}
          title={following ? "Bỏ theo dõi" : "Theo dõi truyện"}
          aria-label={`${following ? "Bỏ theo dõi" : "Theo dõi"} ${manga.title}`}
          aria-pressed={following}
        >
          {following ? <Check size={17} /> : <Bookmark size={17} />}
        </button>
      </div>
      <h3>
        <Link href={mangaHref(manga)}>{manga.title}</Link>
      </h3>
      <p>{manga.genres.slice(0, 2).join(" · ") || manga.author || "Manga"}</p>
      {manga.latestChapter && (
        <Link className="card-chapter" href={mangaHref(manga)}>
          Chương {manga.latestChapter}
          <ArrowRight size={12} />
        </Link>
      )}
    </article>
  );
}

export function SectionHeading({
  title,
  subtitle,
  href,
  children,
}: {
  title: string;
  subtitle?: string;
  href?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="section-heading">
      <div>
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children ??
        (href && (
          <Link className="text-link" href={href}>
            Xem tất cả <ArrowRight size={15} />
          </Link>
        ))}
    </div>
  );
}

export function EmptyState({
  title = "Chưa có truyện nào",
  description,
  action,
  href,
  onAction,
  error = false,
}: {
  title?: string;
  description?: string;
  action?: string;
  href?: string;
  onAction?: () => void;
  error?: boolean;
}) {
  return (
    <div className="empty-state" role={error ? "alert" : undefined}>
      <div className="empty-icon">
        {error ? <CircleAlert size={27} /> : <Search size={27} />}
      </div>
      <h2>{title}</h2>
      {description && <p>{description}</p>}
      {action &&
        (href ? (
          <Link className="button primary" href={href}>
            {action}
            <ArrowRight size={16} />
          </Link>
        ) : (
          <button className="button primary" onClick={onAction}>
            <RefreshCw size={16} />
            {action}
          </button>
        ))}
    </div>
  );
}

export function PageSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      className="container page-skeleton"
      role="status"
      aria-label="Đang tải nội dung"
    >
      <span className="sr-only">Đang tải nội dung...</span>
      <div className="skeleton skeleton-heading" />
      <div className="manga-grid">
        {Array.from({ length: count }, (_, index) => (
          <div key={index}>
            <div className="skeleton skeleton-cover" />
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line short" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function CatalogBoundary({ children }: { children: React.ReactNode }) {
  const { loading, error, retry } = useApp();
  if (loading) return <PageSkeleton />;
  if (error)
    return (
      <div className="container">
        <EmptyState
          error
          title="Chưa thể tải truyện"
          description={error}
          action="Thử lại"
          onAction={retry}
        />
      </div>
    );
  return children;
}
