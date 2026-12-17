"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, BookOpen, ChevronLeft, ChevronRight, Eye, ImagePlus, Pencil, Plus, RefreshCw, Search, Shapes, Star } from "lucide-react";
import { dashboardStats } from "@/lib/dashboard";
import { mangaHref, statusLabels, type MangaStatus } from "@/lib/types";
import { useCatalog } from "./providers";
import { CatalogBoundary, Cover, EmptyState, RelativeTime } from "./ui";
import styles from "./dashboard.module.css";
import { ComicTypeFilters } from "./comic-types";
import { comicTypeLabels, normalizeComicType } from "@/lib/comic-types.mjs";

const number = (value: number) => value.toLocaleString("vi-VN");
const pageSize = 10;

export function DashboardPage() {
  const { mangas, loading, error, retry, comicTypes } = useCatalog();
  const [query, setQuery] = useState("");
  const [comicType, setComicType] = useState("");
  const [status, setStatus] = useState<MangaStatus | "all">("all");
  const [sort, setSort] = useState("updated");
  const [page, setPage] = useState(1);
  const stats = dashboardStats(mangas);
  const filtered = mangas.filter((manga) =>
    (status === "all" || manga.status === status) &&
    (!comicType || normalizeComicType(manga.comicType) === comicType) &&
    `${manga.title} ${manga.author ?? ""}`.toLocaleLowerCase("vi").includes(query.trim().toLocaleLowerCase("vi")),
  ).sort((a, b) => sort === "views" ? b.views - a.views : sort === "rating" ? b.rating - a.rating : Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const rows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const cards = [
    { label: "Tổng số truyện", value: number(stats.total), note: "Trong danh mục hiện tại", icon: BookOpen },
    { label: "Tổng lượt xem", value: number(stats.views), note: "Lượt xem tích lũy của truyện", icon: Eye },
    { label: "Đánh giá trung bình", value: stats.rating === null ? "—" : stats.rating.toFixed(2), note: `${number(stats.rated)} truyện có điểm đánh giá`, icon: Star },
    { label: "Thể loại", value: number(stats.genres), note: "Đang có trong danh mục", icon: Shapes },
  ];

  return <div className={`container inner-page ${styles.dashboard}`}>
    <div className="breadcrumb"><Link href="/">Trang chủ</Link><span>/</span><span>Dashboard</span></div>
    <div className={styles.heading}>
      <div><span className="eyebrow">NEXUS MANGA / QUẢN TRỊ</span><h1>Tổng quan</h1><p>Theo dõi kho truyện và quản lý nội dung tại một nơi.</p></div>
      <button className="button secondary" onClick={retry} disabled={loading}><RefreshCw size={16} aria-hidden="true" />{loading ? "Đang tải…" : "Làm mới dữ liệu"}</button>
    </div>
    <div className={styles.quickActions}><Link className="button primary" href="/dashboard/manage?create=manga"><Plus size={17} />Tạo truyện</Link><Link className="button secondary" href="/dashboard/manage"><Pencil size={17} />Quản lý truyện & ảnh bìa</Link></div>
    <CatalogBoundary>
      {mangas.length === 0 ? <EmptyState title="Chưa có truyện để thống kê" description="Dashboard sẽ hiển thị khi danh mục có dữ liệu." /> : <>
        <div className={styles.stats}>{cards.map(({ label, value, note, icon: Icon }) => <article className={styles.stat} key={label}><div><span>{label}</span><Icon size={20} aria-hidden="true" /></div><strong>{value}</strong><p>{note}</p></article>)}</div>
        <div className={styles.overview}>
          <section className={styles.panel} aria-labelledby="dashboard-status"><div className={styles.panelHeading}><div><h2 id="dashboard-status">Trạng thái truyện</h2><p>Phân bố toàn bộ danh mục</p></div><span className={styles.badge}>{number(stats.total)} truyện</span></div>
            <div className={styles.statuses}>{(Object.keys(statusLabels) as MangaStatus[]).map((key) => {
              const count = stats.statuses[key];
              const percent = count / stats.total * 100;
              return <div key={key}><div className={styles.statusLabel}><span>{statusLabels[key]}</span><strong>{number(count)} <small>({percent.toFixed(0)}%)</small></strong></div><div className={styles.track} role="meter" aria-label={statusLabels[key]} aria-valuemin={0} aria-valuemax={stats.total} aria-valuenow={count}><span className={styles[key]} style={{ width: `${percent}%` }} /></div></div>;
            })}</div>
          </section>
          <section className={styles.panel} aria-labelledby="dashboard-top"><div className={styles.panelHeading}><div><h2 id="dashboard-top">Được đọc nhiều nhất</h2><p>Top 5 theo lượt xem tích lũy</p></div><Eye size={20} aria-hidden="true" /></div>
            {stats.top.length ? <ol className={styles.top}>{stats.top.map((manga, index) => <li key={manga.id}><Link href={mangaHref(manga)}><span className={styles.rank}>{String(index + 1).padStart(2, "0")}</span><span className={styles.topTitle}>{manga.title}<small>{manga.author || "Chưa rõ tác giả"}</small></span><strong>{number(manga.views)}<small>lượt xem</small></strong><ArrowUpRight size={16} aria-hidden="true" /></Link></li>)}</ol> : <div className={styles.noViews}><Eye size={30} aria-hidden="true" /><strong>Chưa có lượt xem</strong><p>Xếp hạng sẽ xuất hiện khi truyện có lượt xem.</p></div>}
          </section>
        </div>
        <section className={styles.panel} aria-labelledby="dashboard-catalog">
          <div className={styles.panelHeading}><div><h2 id="dashboard-catalog">Danh mục truyện</h2><p>Tìm truyện và theo dõi lần cập nhật gần nhất.</p></div><Link className="text-link" href="/browse">Khám phá <ArrowUpRight size={15} /></Link></div>
          <ComicTypeFilters records={mangas} selected={comicType} onChange={(value) => { setComicType(value); setPage(1); }} />
          <div className={styles.filters}>
            <label className={styles.search}><Search size={17} aria-hidden="true" /><input aria-label="Tìm truyện hoặc tác giả" placeholder="Tìm truyện, tác giả…" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} /></label>
            <select aria-label="Lọc trạng thái" value={status} onChange={(event) => { setStatus(event.target.value as MangaStatus | "all"); setPage(1); }}><option value="all">Tất cả trạng thái</option>{(Object.keys(statusLabels) as MangaStatus[]).map((key) => <option key={key} value={key}>{statusLabels[key]}</option>)}</select>
            <select aria-label="Sắp xếp truyện" value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }}><option value="updated">Mới cập nhật</option><option value="views">Lượt xem cao nhất</option><option value="rating">Đánh giá cao nhất</option></select>
          </div>
          {rows.length ? <><div className={styles.tableWrap}><table className={styles.table}><caption className="sr-only">Danh mục truyện từ API backend</caption><thead><tr><th scope="col">Truyện / Tác giả</th><th scope="col">Trạng thái</th><th scope="col">Lượt xem</th><th scope="col">Đánh giá</th><th scope="col">Cập nhật</th><th scope="col">Thao tác</th></tr></thead><tbody>{rows.map((manga) => <tr key={manga.id}><td><Link href={mangaHref(manga)} className={styles.manga}><Cover manga={manga} /><span><strong>{manga.title}</strong><small>{manga.author || "Chưa rõ tác giả"} · {comicTypes.find((type) => type.value === manga.comicType)?.label ?? comicTypeLabels[normalizeComicType(manga.comicType)]}</small></span></Link></td><td data-label="Trạng thái"><span className={`${styles.badge} ${styles[manga.status]}`}>{statusLabels[manga.status]}</span></td><td data-label="Lượt xem">{number(manga.views)}</td><td data-label="Đánh giá">{manga.rating > 0 ? manga.rating.toFixed(2) : "Chưa có"}</td><td data-label="Cập nhật"><RelativeTime date={manga.updatedAt} /></td><td><div className={styles.rowActions}><Link className="button secondary" href={`/dashboard/manage?manga=${manga.id}&action=edit`} aria-label={`Sửa ${manga.title}`}><Pencil size={15} />Sửa truyện</Link><Link className="button secondary" href={`/dashboard/manage?manga=${manga.id}&action=cover`} aria-label={`Đổi ảnh bìa ${manga.title}`}><ImagePlus size={15} />Đổi ảnh bìa</Link></div></td></tr>)}</tbody></table></div>
          <div className={styles.pagination}><p role="status">{number(filtered.length)} truyện · Trang {currentPage}/{totalPages}</p><div><button className="icon-button" aria-label="Trang trước" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={18} /></button><button className="icon-button" aria-label="Trang sau" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)}><ChevronRight size={18} /></button></div></div></> : <EmptyState title="Không tìm thấy truyện" description="Thử thay đổi từ khóa hoặc trạng thái." action="Xóa bộ lọc" onAction={() => { setQuery(""); setStatus("all"); setComicType(""); setPage(1); }} />}
        </section>
        <p className={styles.footnote}>Thống kê tổng hợp từ danh mục hiện tại. Lượt xem là số tích lũy; điểm trung bình chỉ tính các truyện có điểm lớn hơn 0.</p>
      </>}
    </CatalogBoundary>
    {!loading && !error && <p className="sr-only" role="status">Đã tải dữ liệu dashboard.</p>}
  </div>;
}
