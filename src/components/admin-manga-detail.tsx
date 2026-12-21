"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, FolderInput, ImagePlus, MoreHorizontal, Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { deleteAdminRecord, loadAdminChapters, loadAdminGenres, loadAdminManga, loadAdminPages, saveAdminChapter } from "@/lib/admin";
import type { AdminChapter, AdminGenre, AdminManga, AdminPage } from "@/lib/admin-types";
import { chapterHref, mangaHref, statusLabels } from "@/lib/types";
import { comicTypeLabels, normalizeComicType } from "@/lib/comic-types.mjs";
import { useAuth } from "./auth-provider";
import { Cover, EmptyState, PageSkeleton } from "./ui";
import { Modal } from "./modal";
import { CoverEditor, MangaEditorDialog } from "./admin-editors";
import { useAdminData } from "./use-admin-data";
import { useAdminQuery } from "./use-admin-query";
import { UploadQueueSummary, useUploadWorkspace } from "./upload-workspace";
import { UploadNotice, type UploadNoticeState } from "./upload-notice";
import styles from "./admin.module.css";

export function AdminMangaDetail({ mangaId }: { mangaId: string }) {
  const { revision } = useUploadWorkspace();
  const loader = useCallback(() => loadAdminManga(mangaId), [mangaId]);
  const { data: manga, loading, error, reload } = useAdminData<AdminManga | null>(loader, null, revision);
  const { data: genres, loading: genresLoading, error: genreError, reload: retryGenres } = useAdminData<AdminGenre[]>(loadAdminGenres, [], revision);
  if (loading) return <PageSkeleton />;
  if (error || !manga) return <div><Link className="text-link" href="/dashboard/manage"><ArrowLeft size={16} />Danh sách truyện</Link><EmptyState error title="Chưa thể mở truyện" description={error || "Truyện không còn tồn tại."} action="Thử lại" onAction={reload} /></div>;
  return <MangaWorkspace manga={manga} genres={genres} genresLoading={genresLoading} genreError={genreError} retryGenres={retryGenres} />;
}

function MangaWorkspace({ manga, genres, genresLoading, genreError, retryGenres }: { manga: AdminManga; genres: AdminGenre[]; genresLoading: boolean; genreError: string; retryGenres: () => void }) {
  const { params, update } = useAdminQuery();
  const { revision, changed, open, pageUploads } = useUploadWorkspace();
  const loader = useCallback(() => loadAdminChapters(manga.id), [manga.id]);
  const { data: records, loading, error, reload } = useAdminData<AdminChapter[]>(loader, [], revision);
  const chapters = [...records].sort((a, b) => Number(b.number) - Number(a.number));
  const chapterId = params.get("chapter");
  const selected = chapterId ? chapters.find((chapter) => chapter.id === chapterId) : chapters[0];
  const firstId = chapters[0]?.id;
  useEffect(() => {
    if (!chapterId && firstId) update((next) => next.set("chapter", firstId), true);
  }, [chapterId, firstId, update]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [editor, setEditor] = useState<"manga" | "cover" | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [deletion, setDeletion] = useState<AdminChapter | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deleteUncertain, setDeleteUncertain] = useState(false);
  const action = editor ?? (params.get("action") === "cover" ? "cover" : params.get("action") === "edit" ? "manga" : null);
  const closeEditor = () => { setEditor(null); update((next) => next.delete("action"), true); };
  const list = params.get("list");
  const back = `/dashboard/manage${list ? `?${new URLSearchParams(list)}` : ""}`;
  const shown = chapters.filter((chapter) => (!status || chapter.status === status) && `${chapter.number} ${chapter.title ?? ""}`.toLocaleLowerCase("vi").includes(query.trim().toLocaleLowerCase("vi")));
  const pendingUpload = (id: string) => pageUploads.jobs.some((job) => job.manga.id === manga.id && job.chapter.id === id && (job.state === "uploading" || job.state === "uncertain"));
  async function removeChapter() {
    if (!deletion || deleting || deleteUncertain || pendingUpload(deletion.id)) return;
    setDeleting(true); setDeleteError("");
    try {
      const result = await deleteAdminRecord("chapter", deletion.id, manga.id);
      if (result.error) { setDeleteError(result.error); setDeleteUncertain(result.uncertain === true); }
      else {
        if (selected?.id === deletion.id) update((next) => next.delete("chapter"), true);
        pageUploads.dismiss(manga.id, deletion.id); setDeletion(null); changed(); reload();
      }
    } catch { setDeleteError("Chưa xác nhận được kết quả xóa. Tải lại danh sách để kiểm tra."); setDeleteUncertain(true); }
    finally { setDeleting(false); }
  }
  return <div className={`container inner-page ${styles.manager}`}>
    <Link className={styles.backToList} href={back}><ArrowLeft size={16} />Danh sách truyện</Link>
    <section className={styles.mangaOverview} aria-label="Thông tin truyện">
      <Cover manga={{ title: manga.title, cover: manga.coverImage }} />
      <div className={styles.overviewInfo}><h1>{manga.title}</h1><div className={styles.metadataChips}><span>{comicTypeLabels[normalizeComicType(manga.comicType)]}</span><span className={styles.stateBadge} data-state={manga.status}>{statusLabels[manga.status]}</span></div><div className={styles.metadataChips}>{manga.genres.map((genre) => <span key={genre.id}>{genre.name}</span>)}</div><dl><div><dt>Tác giả</dt><dd>{manga.author || "Chưa rõ"}</dd></div><div><dt>Họa sĩ</dt><dd>{manga.artist || "Chưa rõ"}</dd></div><div><dt>Năm phát hành</dt><dd>{manga.releaseYear || "Chưa rõ"}</dd></div><div><dt>Slug</dt><dd>{manga.slug}</dd></div></dl>{manga.description && <p className={styles.overviewDescription}>{manga.description}</p>}</div>
      <div className={styles.overviewActions}><button className="button primary" onClick={() => setEditor("manga")}><Pencil size={16} />Sửa thông tin</button><button className="button secondary" onClick={() => setEditor("cover")}><ImagePlus size={16} />Đổi ảnh bìa</button><Link className="button secondary" href={mangaHref(manga)}><ArrowUpRight size={16} />Xem trang đọc</Link></div>
    </section>
    <div className={styles.chapterWorkspace}>
      <section className={styles.workspacePanel} aria-label="Danh sách chương">
        <div className={styles.panelHeading}><h2>Danh sách chương</h2><div className={styles.actions}><button className="button primary" onClick={() => open(manga, { kind: "new" })}><Plus size={16} />Upload chương</button><button className="button secondary" onClick={() => open(manga, { kind: "import" })}><FolderInput size={16} />Nhập thư mục</button><button className="icon-button" aria-label="Tải lại chương" disabled={loading} onClick={reload}><RefreshCw size={16} /></button></div></div>
        <div className={styles.chapterFilters}><label className={styles.search}><Search size={16} /><input aria-label="Tìm chương" placeholder="Tìm số chương hoặc tiêu đề…" value={query} onChange={(event) => setQuery(event.target.value)} /></label><select aria-label="Trạng thái chương" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">Tất cả trạng thái</option><option value="draft">Bản nháp</option><option value="published">Đã xuất bản</option></select></div>
        {loading ? <p role="status">Đang tải chương…</p> : error ? <EmptyState error title="Chưa thể tải chương" description={error} action="Thử lại" onAction={reload} /> : <><div className={styles.chapterTableWrap}><table className={`${styles.table} ${styles.chapterTable}`}><thead><tr><th scope="col">Chương</th><th scope="col">Trạng thái</th><th scope="col">Thao tác</th></tr></thead><tbody>{shown.map((chapter) => <tr key={chapter.id} data-selected={chapter.id === selected?.id}><td><button className={styles.chapterSelect} onClick={() => update((next) => next.set("chapter", chapter.id))} aria-pressed={chapter.id === selected?.id}><strong>Chương {chapter.number}</strong>{chapter.title && <small>{chapter.title}</small>}</button></td><td><span className={styles.stateBadge} data-state={chapter.status}>{chapter.status === "draft" ? "Bản nháp" : "Đã xuất bản"}</span></td><td><div className={styles.rowActions}><button className="icon-button" aria-label={`Ảnh trang chương ${chapter.number}`} onClick={() => update((next) => next.set("chapter", chapter.id))}><ImagePlus size={16} /></button><button className="icon-button" aria-label={`Sửa chương ${chapter.number}`} disabled={pendingUpload(chapter.id)} onClick={() => open(manga, { kind: "edit", chapter })}><Pencil size={16} /></button><details className={styles.rowMenu}><summary aria-label={`Thao tác chương ${chapter.number}`}><MoreHorizontal size={18} /></summary><div>{chapter.status === "published" && <Link href={chapterHref(manga.id, chapter.id)}>Đọc chương</Link>}<button className={styles.danger} disabled={pendingUpload(chapter.id)} onClick={() => { setDeleteError(""); setDeleteUncertain(false); setDeletion(chapter); }}><Trash2 size={15} />Xóa chương</button></div></details></div></td></tr>)}</tbody></table></div>{shown.length === 0 && <p className={styles.notice}>{chapters.length ? "Không có chương khớp bộ lọc." : "Chưa có chương. Upload chương để bắt đầu."}</p>}<p className={styles.filterHint}>{shown.length} / {chapters.length} chương</p></>}
      </section>
      {selected ? <ChapterPages key={selected.id} manga={manga} chapter={selected} /> : <section className={styles.workspacePanel}><EmptyState title={chapterId && !loading && !error ? "Chương không thuộc truyện hoặc đã bị xóa" : "Chọn một chương để xem ảnh"} action={chapterId ? "Chọn lại chương" : undefined} onAction={() => update((next) => next.delete("chapter"), true)} /></section>}
    </div>
    <UploadQueueSummary />
    {action === "manga" && <>{genresLoading ? <Modal title="Đang tải thể loại" onClose={closeEditor}><PageSkeleton count={0} /></Modal> : genreError ? <Modal title="Chưa thể tải thể loại" onClose={closeEditor}><EmptyState error title="Chưa thể sửa truyện" description={genreError} action="Thử lại" onAction={retryGenres} /></Modal> : <MangaEditorDialog record={manga} genres={genres} onClose={closeEditor} onSaved={() => { closeEditor(); changed(); }} onCoverSaved={changed} />}</>}
    {action === "cover" && <Modal className={styles.dialog} title={`Đổi ảnh bìa: ${manga.title}`} onClose={closeEditor} closeDisabled={coverBusy}><CoverEditor record={manga} onUpdated={changed} onBusyChange={setCoverBusy} /></Modal>}
    {deletion && <Modal title={`Xóa chương ${deletion.number}`} onClose={() => setDeletion(null)} closeDisabled={deleting}><div className={styles.form}><p>Xóa chương và toàn bộ ảnh trang trực thuộc? Thao tác không thể hoàn tác.</p>{deleteError && <p role="alert" className={styles.error}>{deleteError}</p>}<div className={styles.actions}><button className="button secondary" disabled={deleting} onClick={() => { if (deleteUncertain) { reload(); changed(); } setDeletion(null); }}>Hủy / tải lại</button><button className={`button primary ${styles.deleteButton}`} disabled={deleting || deleteUncertain} onClick={() => void removeChapter()}>{deleting ? "Đang xóa…" : "Xóa chương"}</button></div></div></Modal>}
  </div>;
}

function ChapterPages({ manga, chapter }: { manga: AdminManga; chapter: AdminChapter }) {
  const { user } = useAuth();
  const { revision, changed, pageUploads } = useUploadWorkspace();
  const loader = useCallback(() => loadAdminPages(manga.id, chapter.id), [manga.id, chapter.id]);
  const { data: records, loading, error, reload } = useAdminData<AdminPage[]>(loader, [], revision);
  const pages = [...records].sort((a, b) => a.pageNumber - b.pageNumber);
  const [preview, setPreview] = useState<AdminPage | null>(null);
  const [notice, setNotice] = useState<UploadNoticeState | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const nextPage = pages.length ? Math.max(...pages.map((page) => page.pageNumber)) + 1 : 1;
  const job = pageUploads.jobs.find((item) => item.manga.id === manga.id && item.chapter.id === chapter.id);
  const blocked = busy || loading || chapter.status !== "draft" || job?.state === "uploading" || job?.state === "uncertain";
  async function toggleStatus() {
    if (submitting.current || job?.state === "uploading" || job?.state === "uncertain" || notice?.state === "uncertain") return;
    submitting.current = true; setBusy(true); setNotice(null);
    const form = new FormData(); form.set("number", chapter.number); form.set("title", chapter.title ?? ""); form.set("status", chapter.status === "draft" ? "published" : "draft");
    try {
      const result = await saveAdminChapter(manga.id, chapter.id, form, user?.id);
      if (result.error) setNotice({ state: result.uncertain ? "uncertain" : "failed", message: result.error, failure: result });
      else if (result.data) { setNotice({ state: "success", message: result.data.status === "published" ? "Đã xuất bản chương." : "Đã chuyển chương sang bản nháp." }); changed(); }
    } catch { setNotice({ state: "uncertain", message: "Chưa xác nhận được trạng thái chương. Tải lại để kiểm tra trước khi thao tác tiếp." }); }
    finally { submitting.current = false; setBusy(false); }
  }
  async function verifyStatus() {
    if (submitting.current) return;
    submitting.current = true; setBusy(true);
    try {
      const result = await loadAdminChapters(manga.id);
      const current = result.data?.find((item) => item.id === chapter.id);
      if (!current) setNotice({ state: "uncertain", message: result.error || "Chưa tìm thấy chương. Tải lại danh sách để kiểm tra." });
      else {
        setNotice({ state: "success", message: `Đã kiểm tra trên máy chủ: ${current.status === "published" ? "chương đã xuất bản" : "chương ở bản nháp"}.` });
        changed(); reload();
      }
    } catch { setNotice({ state: "uncertain", message: "Chưa thể kiểm tra trạng thái chương. Vui lòng thử kiểm tra lại." }); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <section className={styles.workspacePanel} aria-label={`Ảnh trang chương ${chapter.number}`}>
    <div className={styles.panelHeading}><div><h2>Ảnh trang · Chương {chapter.number}</h2><span className={styles.stateBadge} data-state={chapter.status}>{chapter.status === "draft" ? "Bản nháp" : "Đã xuất bản"}</span></div><button className={`button ${chapter.status === "draft" ? "primary" : "secondary"}`} disabled={busy || loading || job?.state === "uploading" || job?.state === "uncertain" || notice?.state === "uncertain"} onClick={() => void toggleStatus()}>{busy ? "Đang lưu…" : chapter.status === "draft" ? "Xuất bản chương" : "Chuyển sang nháp"}</button></div>
    <UploadNotice notice={notice} />{notice?.state === "uncertain" && <button className="button secondary" disabled={busy} onClick={() => void verifyStatus()}>Tải lại trạng thái chương</button>}
    {loading ? <p role="status">Đang tải ảnh trang…</p> : error ? <EmptyState error title="Chưa thể tải ảnh" description={error} action="Thử lại" onAction={reload} /> : <><p className={styles.resultCount}>{pages.length} trang hiện có</p><div className={styles.pageGrid}>{pages.map((page) => <button key={page.pageNumber} onClick={() => setPreview(page)} aria-label={`Xem ảnh trang ${page.pageNumber}`}><Image src={page.url} alt={`Trang ${page.pageNumber}`} width={180} height={240} loading="lazy" unoptimized /><span>Trang {page.pageNumber}</span></button>)}</div>{!pages.length && <p className={styles.notice}>Chưa có ảnh trang.</p>}</>}
    <form className={styles.appendPages} aria-label="Tải thêm ảnh trang" onSubmit={(event) => { event.preventDefault(); void pageUploads.upload(manga.id, chapter.id); }}>
      <fieldset disabled={blocked || !!error}>
        <div className={styles.appendControls}><label>Trang bắt đầu<input aria-label="Trang bắt đầu" type="number" required min={1} max={2147483647} value={job?.startPage ?? nextPage} onChange={(event) => pageUploads.setDraft(manga, chapter, String(nextPage), { startPage: event.target.value })} /></label><label className="button secondary">Chọn ảnh<input aria-label="Chọn ảnh trang" type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" onClick={(event) => { event.currentTarget.value = ""; }} onChange={(event) => pageUploads.setDraft(manga, chapter, String(nextPage), { files: Array.from(event.target.files ?? []).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })) })} /></label><button className="button primary" type="submit" disabled={!job?.files.length || !job.confirmed}>Tải thêm ảnh</button></div>
        {!!job?.files.length && <details className={styles.selectedFiles}><summary>{job.files.length} ảnh đã chọn</summary><ol>{job.files.map((file, index) => <li key={`${index}:${file.name}`}>{file.name}</li>)}</ol></details>}
        <label className={styles.check}><input type="checkbox" checked={job?.confirmed ?? false} onChange={(event) => pageUploads.setDraft(manga, chapter, String(nextPage), { confirmed: event.target.checked })} />Chỉ tải thêm vào số trang chưa tồn tại.</label>
      </fieldset>
      <p className={styles.help}>Chỉ tải thêm ảnh khi chương ở trạng thái bản nháp. Ảnh được sắp theo tên tệp, tối đa 100 ảnh và 80 MiB mỗi lượt.</p>
      {job?.message && <p role="status" className={job.state === "failed" || job.state === "uncertain" ? styles.error : styles.help}>{job.message}</p>}
      {job?.state === "uncertain" && <button type="button" className="button secondary" onClick={() => void pageUploads.verify(manga.id, chapter.id)}>Kiểm tra kết quả trên máy chủ</button>}
    </form>
    {preview && <Modal title={`Trang ${preview.pageNumber} · Chương ${chapter.number}`} className={styles.imageDialog} onClose={() => setPreview(null)}><Image src={preview.url} alt={`Trang ${preview.pageNumber}`} width={1000} height={1400} unoptimized /></Modal>}
  </section>;
}
