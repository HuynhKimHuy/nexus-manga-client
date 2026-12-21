"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ImagePlus, MoreHorizontal, Pencil, Plus, RefreshCw, Search, SlidersHorizontal, Trash2 } from "lucide-react";
import { deleteAdminRecord, loadAdminCatalog, loadAdminMangas } from "@/lib/admin";
import { filterAdminMangas } from "@/lib/admin-manga-filters";
import type { AdminGenre, AdminManga } from "@/lib/admin-types";
import { mangaHref, statusLabels } from "@/lib/types";
import { useCatalog, useToast } from "./providers";
import { Cover, EmptyState } from "./ui";
import { Modal } from "./modal";
import { useAdminData } from "./use-admin-data";
import { useAdminQuery } from "./use-admin-query";
import { useUploadWorkspace } from "./upload-workspace";
import { comicTypeLabels, isComicType, normalizeComicType } from "@/lib/comic-types.mjs";
import { ComicTypeFilters } from "./comic-types";
import { ClassificationEditor, CoverEditor, GenreEditor, MangaEditorDialog } from "./admin-editors";
import styles from "./admin.module.css";

type Catalog = { mangas: AdminManga[]; genres: AdminGenre[] };
type Editor = { kind: "manga"; record?: AdminManga } | { kind: "genre"; record?: AdminGenre } | { kind: "cover" | "classification"; record: AdminManga };
type Deletion = { kind: "manga" | "genre"; id: string; title: string };
const filterKeys = ["q", "comicType", "status", "genre", "sort", "page", "size"];

export function AdminManager() {
  const { params, update } = useAdminQuery();
  const { retry: refreshCatalog, comicTypes } = useCatalog();
  const toast = useToast();
  const { revision } = useUploadWorkspace();
  const { data: catalog, loading: catalogLoading, error: catalogError, reload: reloadCatalog } = useAdminData<Catalog>(loadAdminCatalog, { mangas: [], genres: [] }, revision);
  const tab = params.get("tab") === "genre" ? "genre" : "manga";
  const committedQuery = params.get("q") || "";
  const [draft, setDraft] = useState({ observed: committedQuery, value: committedQuery });
  if (draft.observed !== committedQuery) setDraft({ observed: committedQuery, value: committedQuery });
  const query = draft.value;
  const [composing, setComposing] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (composing || query.trim() === committedQuery) return;
    searchTimer.current = setTimeout(() => update((next) => {
      if (query.trim()) next.set("q", query.trim()); else next.delete("q");
      next.delete("page");
    }), 350);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  }, [query, committedQuery, composing, update]);
  const comicType = isComicType(params.get("comicType")) ? params.get("comicType")! : "";
  const statuses = params.getAll("status");
  const genres = params.getAll("genre");
  const sort = params.get("sort") || "default";
  const pageSize = [12, 24, 48].includes(Number(params.get("size"))) ? Number(params.get("size")) : 12;
  const [attempt, setAttempt] = useState(0);
  const requestKey = JSON.stringify({ comicType, statuses, genres, search: committedQuery, revision, attempt });
  const [response, setResponse] = useState<{ key: string; data: AdminManga[]; error?: string } | null>(null);
  useEffect(() => {
    if (tab !== "manga") return;
    let cancelled = false;
    loadAdminMangas(JSON.parse(requestKey)).then((result) => {
      if (!cancelled) setResponse({ key: requestKey, data: result.data ?? [], error: result.error });
    }).catch(() => { if (!cancelled) setResponse({ key: requestKey, data: [], error: "Không thể tải truyện. Vui lòng thử lại." }); });
    return () => { cancelled = true; };
  }, [requestKey, tab]);
  const loading = catalogLoading || (tab === "manga" && response?.key !== requestKey);
  const error = catalogError || (tab === "manga" && response?.key === requestKey ? response.error : "");
  const reload = () => { reloadCatalog(); setAttempt((value) => value + 1); };
  const resetFilters = () => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    setDraft({ observed: committedQuery, value: "" });
    update((next) => filterKeys.forEach((key) => next.delete(key)));
    setAttempt((value) => value + 1);
  };
  function changeFilter(key: string, value: string, multiple = false) {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    update((next) => {
      if (query.trim()) next.set("q", query.trim()); else next.delete("q");
      if (multiple) {
        const values = next.getAll(key);
        const selected = values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
        next.delete(key); selected.forEach((item) => next.append(key, item));
      } else if (value) next.set(key, value); else next.delete(key);
      next.delete("page");
    });
  }
  const hasFilters = Boolean(query.trim() || comicType || statuses.length || genres.length || sort !== "default");
  const [localEditor, setEditor] = useState<Editor | null>(null);
  const requestedManga = catalog.mangas.find((manga) => manga.id === params.get("manga"));
  const editor: Editor | null = localEditor ?? (requestedManga
    ? { kind: params.get("action") === "cover" ? "cover" : "manga", record: requestedManga }
    : params.get("create") === "manga" ? { kind: "manga" } : null);
  const closeEditor = () => { setEditor(null); update((next) => ["manga", "action", "create"].forEach((key) => next.delete(key)), true); };
  const [deletion, setDeletion] = useState<Deletion | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const changed = () => { refreshCatalog(); reload(); };
  const saved = () => { closeEditor(); toast("Đã lưu thay đổi."); changed(); };
  const filteredMangas = filterAdminMangas(response?.key === requestKey ? response.data : [], { comicType, statuses, genres }, committedQuery, sort);
  const filteredGenres = catalog.genres.filter((genre) => `${genre.name} ${genre.slug}`.toLocaleLowerCase("vi").includes(committedQuery.toLocaleLowerCase("vi")));
  const total = tab === "manga" ? filteredMangas.length : filteredGenres.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(totalPages, Math.max(1, Math.floor(Number(params.get("page"))) || 1));
  const start = (page - 1) * pageSize;
  const listQuery = new URLSearchParams(params);
  ["manga", "action", "create"].forEach((key) => listQuery.delete(key));
  const detailHref = (id: string) => `/dashboard/manage/${id}${listQuery.size ? `?list=${encodeURIComponent(listQuery.toString())}` : ""}`;

  async function remove() {
    if (!deletion) return;
    setDeleting(true); setDeleteError("");
    try {
      const result = await deleteAdminRecord(deletion.kind, deletion.id);
      if (result.error) setDeleteError(result.error);
      else { setDeletion(null); toast("Đã xóa dữ liệu."); changed(); }
    } catch { setDeleteError("Không thể xóa dữ liệu. Vui lòng thử lại."); }
    finally { setDeleting(false); }
  }

  return <div className={`container inner-page ${styles.manager}`}>
    <div className={styles.heading}>
      <div><h1>{tab === "manga" ? "Quản lý truyện" : "Quản lý thể loại"}</h1><p>{tab === "manga" ? "Quản lý thông tin, chương và ảnh trang của từng truyện." : "Sắp xếp thể loại dùng chung cho kho truyện."}</p></div>
      <div className={styles.actions}><button className="icon-button" aria-label="Tải lại danh sách" disabled={loading} onClick={reload}><RefreshCw size={18} /></button><button className="button primary" disabled={catalogLoading || !!catalogError} onClick={() => setEditor({ kind: tab })}><Plus size={17} />{tab === "manga" ? "Tạo truyện" : "Tạo thể loại"}</button></div>
    </div>
    <section className={styles.catalogFilters} aria-label={tab === "manga" ? "Bộ lọc quản lý truyện" : "Tìm thể loại"}>
      {tab === "manga" && <ComicTypeFilters records={catalog.mangas} selected={comicType} onChange={(value) => changeFilter("comicType", value)} />}
      <div className={styles.filterBar}>
        <label className={styles.search}><Search size={17} /><input aria-label="Tìm nội dung quản lý" maxLength={255} placeholder={tab === "manga" ? "Tìm tên truyện hoặc tác giả…" : "Tìm tên thể loại hoặc slug…"} value={query} onChange={(event) => setDraft({ observed: committedQuery, value: event.target.value })} onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} onKeyDown={(event) => { if (event.key === "Enter" && !composing) { event.preventDefault(); changeFilter("q", query.trim()); } }} /></label>
        {tab === "manga" && <>
          <details className={styles.filterDropdown}><summary><SlidersHorizontal size={15} />Trạng thái{statuses.length ? ` (${statuses.length})` : ""}</summary><fieldset><legend className="sr-only">Trạng thái truyện</legend>{Object.entries(statusLabels).map(([value, label]) => <label key={value}><input type="checkbox" checked={statuses.includes(value)} onChange={() => changeFilter("status", value, true)} />{label}</label>)}</fieldset></details>
          <details className={styles.filterDropdown}><summary>Thể loại{genres.length ? ` (${genres.length})` : ""}</summary><fieldset><legend className="sr-only">Thể loại truyện</legend>{catalog.genres.map((genre) => <label key={genre.id}><input type="checkbox" checked={genres.includes(genre.slug)} onChange={() => changeFilter("genre", genre.slug, true)} />{genre.name}</label>)}{!catalog.genres.length && <p>Chưa có thể loại</p>}</fieldset></details>
          <select aria-label="Sắp xếp truyện quản lý" value={sort} onChange={(event) => changeFilter("sort", event.target.value)}><option value="default">Mặc định</option><option value="title-asc">Tên A–Z</option><option value="title-desc">Tên Z–A</option></select>
        </>}
        <button className="text-button" disabled={!hasFilters} onClick={resetFilters}>Đặt lại</button>
      </div>
      {tab === "manga" && <p className={styles.filterHint}>Bộ lọc tự cập nhật khi chọn</p>}
    </section>
    <p className={styles.resultCount} role="status" aria-live="polite">{loading ? "Đang tải kết quả…" : error ? "Chưa thể tải kết quả" : `Hiển thị ${total ? start + 1 : 0}–${Math.min(start + pageSize, total)} trong ${total} ${tab === "manga" ? "truyện" : "thể loại"}`}</p>
    <div aria-busy={loading}>
      {loading ? <p role="status" className={styles.notice}>Đang tải nội dung quản trị…</p> : error ? <EmptyState error title="Chưa thể tải nội dung" description={error} action="Thử lại" onAction={reload} /> : total === 0 ? <EmptyState title={hasFilters ? "Không tìm thấy nội dung phù hợp" : tab === "manga" ? "Chưa có truyện" : "Chưa có thể loại"} description="Thử thay đổi bộ lọc hoặc tạo nội dung mới." action={hasFilters ? "Xóa bộ lọc" : undefined} onAction={resetFilters} /> : <div className={styles.tableWrap}>
        {tab === "manga" ? <table className={`${styles.table} ${styles.mangaTable}`}><caption className="sr-only">Quản lý truyện</caption><thead><tr><th scope="col">Truyện</th><th scope="col">Loại truyện</th><th scope="col">Trạng thái</th><th scope="col">Thể loại</th><th scope="col">Thao tác</th></tr></thead><tbody>{filteredMangas.slice(start, start + pageSize).map((manga) => <tr key={manga.id}>
          <td><Link href={detailHref(manga.id)} className={styles.manga}><Cover manga={{ title: manga.title, cover: manga.coverImage }} /><span><strong>{manga.title}</strong><small>{manga.author || "Chưa rõ tác giả"}{manga.isFeatured ? " · Nổi bật" : ""}</small></span></Link></td>
          <td data-label="Loại truyện">{comicTypes.find((type) => type.value === manga.comicType)?.label ?? comicTypeLabels[normalizeComicType(manga.comicType)]}</td>
          <td data-label="Trạng thái"><span className={styles.stateBadge} data-state={manga.status}>{statusLabels[manga.status]}</span></td>
          <td data-label="Thể loại">{manga.genres.map((genre) => genre.name).join(", ") || "Chưa có"}</td>
          <td><div className={styles.rowActions}><Link className="button primary" href={detailHref(manga.id)}>Quản lý chương</Link><button className="icon-button" aria-label={`Sửa ${manga.title}`} onClick={() => setEditor({ kind: "manga", record: manga })}><Pencil size={16} /></button><details className={styles.rowMenu}><summary aria-label={`Thao tác khác cho ${manga.title}`}><MoreHorizontal size={19} /></summary><div><button onClick={() => setEditor({ kind: "cover", record: manga })}><ImagePlus size={15} />Đổi ảnh bìa</button><button onClick={() => setEditor({ kind: "classification", record: manga })}>Đổi loại truyện</button><Link href={mangaHref(manga)}>Xem trang đọc</Link><button className={styles.danger} onClick={() => { setDeleteError(""); setDeletion({ kind: "manga", id: manga.id, title: manga.title }); }}><Trash2 size={15} />Xóa truyện</button></div></details></div></td>
        </tr>)}</tbody></table> : <table className={styles.table}><caption className="sr-only">Quản lý thể loại</caption><thead><tr><th scope="col">Tên thể loại</th><th scope="col">Slug</th><th scope="col">Mô tả</th><th scope="col">Thao tác</th></tr></thead><tbody>{filteredGenres.slice(start, start + pageSize).map((genre) => <tr key={genre.id}><td><strong>{genre.name}</strong></td><td>{genre.slug}</td><td>{genre.description || "—"}</td><td><div className={styles.actions}><button className="icon-button" aria-label={`Sửa ${genre.name}`} onClick={() => setEditor({ kind: "genre", record: genre })}><Pencil size={17} /></button><button className={`icon-button ${styles.danger}`} aria-label={`Xóa ${genre.name}`} onClick={() => { setDeleteError(""); setDeletion({ kind: "genre", id: genre.id, title: genre.name }); }}><Trash2 size={17} /></button></div></td></tr>)}</tbody></table>}
        <nav className={styles.tableFooter} aria-label="Phân trang quản lý"><select aria-label="Số dòng mỗi trang" value={pageSize} onChange={(event) => changeFilter("size", event.target.value)}>{[12, 24, 48].map((size) => <option value={size} key={size}>{size} mỗi trang</option>)}</select><div><button className="icon-button" aria-label="Trang trước" disabled={page <= 1} onClick={() => update((next) => next.set("page", String(page - 1)))}><ChevronLeft size={16} /></button><span>Trang {page} / {totalPages}</span><button className="icon-button" aria-label="Trang sau" disabled={page >= totalPages} onClick={() => update((next) => next.set("page", String(page + 1)))}><ChevronRight size={16} /></button></div></nav>
      </div>}
    </div>
    {editor?.kind === "manga" && <MangaEditorDialog key={editor.record?.id ?? "new"} record={editor.record} genres={catalog.genres} onClose={closeEditor} onSaved={saved} onCoverSaved={changed} />}
    {editor?.kind === "classification" && <Modal className={styles.dialog} title={`Đổi loại truyện: ${editor.record.title}`} onClose={closeEditor}><ClassificationEditor key={editor.record.id} record={editor.record} onSaved={saved} /></Modal>}
    {editor?.kind === "cover" && <Modal className={styles.dialog} title={`Đổi ảnh bìa: ${editor.record.title}`} onClose={closeEditor}><CoverEditor record={editor.record} onUpdated={changed} /></Modal>}
    {editor?.kind === "genre" && <Modal className={styles.dialog} title={editor.record ? "Sửa thể loại" : "Tạo thể loại"} onClose={closeEditor}><GenreEditor record={editor.record} onSaved={saved} /></Modal>}
    {deletion && <Modal className={styles.dialog} title="Xác nhận xóa" onClose={() => { if (!deleting) setDeletion(null); }} closeDisabled={deleting}><div className={styles.form}><p>Xóa <strong>{deletion.title}</strong>?</p><p className={styles.help}>Dữ liệu và nội dung trực thuộc sẽ bị xóa. Thao tác này không thể hoàn tác.</p>{deleteError && <p role="alert" className={styles.error}>{deleteError}</p>}<div className={styles.actions}><button className="button secondary" disabled={deleting} onClick={() => setDeletion(null)}>Hủy</button><button className={`button primary ${styles.deleteButton}`} disabled={deleting} onClick={() => void remove()}>{deleting ? "Đang xóa…" : "Xóa vĩnh viễn"}</button></div></div></Modal>}
  </div>;
}
