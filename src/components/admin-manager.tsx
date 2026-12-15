"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { BookOpen, ImagePlus, Pencil, Plus, RefreshCw, Search, Tags, Trash2 } from "lucide-react";
import { deleteAdminRecord, loadAdminCatalog, loadAdminChapters, loadAdminPages, saveAdminChapter, saveAdminGenre, saveAdminManga, saveAdminComicType, uploadAdminCover, uploadAdminPages } from "@/lib/admin";
import type { AdminChapter, AdminGenre, AdminManga, AdminPage, AdminResult } from "@/lib/admin-types";
import { chapterHref, mangaHref, statusLabels } from "@/lib/types";
import { useApp } from "./providers";
import { Cover, EmptyState } from "./ui";
import { Modal } from "./modal";
import { FolderImporter } from "./folder-importer";
import { UploadNotice, type UploadNoticeState } from "./upload-notice";
import { comicTypeLabels, isComicType, normalizeComicType } from "@/lib/comic-types.mjs";
import styles from "./admin.module.css";
import { ComicTypeField, ComicTypeFilters } from "./comic-types";

type Catalog = { mangas: AdminManga[]; genres: AdminGenre[] };
type Editor = { kind: "manga"; record?: AdminManga } | { kind: "genre"; record?: AdminGenre } | { kind: "chapters" | "cover" | "classification"; record: AdminManga };
type Deletion = { kind: "manga" | "genre"; id: string; title: string };
const slugify = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const message = (error: unknown) => error instanceof Error ? error.message : "Không thể hoàn tất yêu cầu. Vui lòng thử lại.";

function Alert({ error }: { error: string }) { return error ? <p className={styles.error} role="alert">{error}</p> : null; }
function Submit({ busy, label = "Lưu thay đổi" }: { busy: boolean; label?: string }) { return <button type="submit" className="button primary" disabled={busy}>{busy ? "Đang xử lý…" : label}</button>; }

function useAdminData<T>(loader: () => Promise<AdminResult<T>>, initial: T) {
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    loader().then((result) => {
      if (cancelled) return;
      if (result.error) setError(result.error);
      else if (result.data !== undefined) { setData(result.data); setError(""); }
    }).catch((error) => { if (!cancelled) setError(message(error)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [loader, attempt]);
  const reload = () => { setLoading(true); setError(""); setAttempt((value) => value + 1); };
  return { data, loading, error, setError, reload };
}

export function AdminManager() {
  const router = useRouter();
  const params = useSearchParams();
  const { retry: refreshCatalog, toast, comicTypes } = useApp();
  const { data: catalog, loading, error, reload } = useAdminData<Catalog>(loadAdminCatalog, { mangas: [], genres: [] });
  const [tab, setTab] = useState<"manga" | "genre">("manga");
  const [query, setQuery] = useState("");
  const [comicType, setComicType] = useState(isComicType(params.get("comicType")) ? params.get("comicType")! : "");
  const [localEditor, setEditor] = useState<Editor | null>(null);
  const requestedManga = catalog.mangas.find((manga) => manga.id === params.get("manga"));
  const editor: Editor | null = localEditor ?? (requestedManga
    ? { kind: params.get("action") === "cover" ? "cover" : "manga", record: requestedManga }
    : params.get("create") === "manga" ? { kind: "manga" } : null);
  const [importBusy, setImportBusy] = useState(false);
  const closeEditor = () => { if (importBusy) return; setEditor(null); if (params.size) router.replace("/dashboard/manage", { scroll: false }); };
  const [deletion, setDeletion] = useState<Deletion | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const changed = () => { refreshCatalog(); void reload(); };
  const saved = () => { closeEditor(); toast("Đã lưu thay đổi."); changed(); };
  const filteredMangas = catalog.mangas.filter((manga) => (!comicType || normalizeComicType(manga.comicType) === comicType) && `${manga.title} ${manga.author ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  const filteredGenres = catalog.genres.filter((genre) => `${genre.name} ${genre.slug}`.toLowerCase().includes(query.trim().toLowerCase()));

  async function remove() {
    if (!deletion) return;
    setDeleting(true); setDeleteError("");
    try {
      const result = await deleteAdminRecord(deletion.kind, deletion.id);
      if (result.error) setDeleteError(result.error);
      else { setDeletion(null); toast("Đã xóa dữ liệu."); changed(); }
    } catch (error) { setDeleteError(message(error)); }
    finally { setDeleting(false); }
  }

  return <div className={`container inner-page ${styles.manager}`}>
    <div className={styles.heading}><div><span className="eyebrow">NEXUS MANGA / QUẢN TRỊ</span><h1>Quản lý truyện</h1><p>Tạo truyện, đăng chương và sắp xếp thể loại.</p></div><button className="button secondary" disabled={loading} onClick={() => void reload()}><RefreshCw size={16} />Tải lại</button></div>
    <div className={styles.toolbar}><div className="tabs"><button className={tab === "manga" ? "active" : ""} onClick={() => { setTab("manga"); setQuery(""); }}><BookOpen size={16} />Truyện ({catalog.mangas.length})</button><button className={tab === "genre" ? "active" : ""} onClick={() => { setTab("genre"); setQuery(""); }}><Tags size={16} />Thể loại ({catalog.genres.length})</button></div><button className="button primary" disabled={loading || !!error} onClick={() => setEditor({ kind: tab })}><Plus size={17} />{tab === "manga" ? "Tạo truyện" : "Tạo thể loại"}</button></div>
    {tab === "manga" && <ComicTypeFilters records={catalog.mangas} selected={comicType} onChange={setComicType} />}
    <label className={styles.search}><Search size={17} /><input aria-label="Tìm nội dung quản lý" placeholder={tab === "manga" ? "Tìm tên truyện, tác giả…" : "Tìm tên thể loại, slug…"} value={query} onChange={(event) => setQuery(event.target.value)} /></label>
    {loading ? <p role="status" className={styles.notice}>Đang tải nội dung quản trị…</p> : error ? <EmptyState error title="Chưa thể tải nội dung" description={error} action="Thử lại" onAction={() => void reload()} /> : tab === "manga" ? filteredMangas.length ? <div className={styles.tableWrap}><table className={`${styles.table} ${styles.mangaTable}`}><caption className="sr-only">Quản lý truyện</caption><thead><tr><th scope="col">Truyện</th><th scope="col">Loại truyện</th><th scope="col">Trạng thái</th><th scope="col">Thể loại</th><th scope="col">Thao tác</th></tr></thead><tbody>{filteredMangas.map((manga) => <tr key={manga.id}><td><Link href={mangaHref(manga)} className={styles.manga}><Cover manga={{ title: manga.title, cover: manga.coverImage }} /><span><strong>{manga.title}</strong><small>{manga.author || "Chưa rõ tác giả"}{manga.isFeatured ? " · Nổi bật" : ""}</small></span></Link></td><td data-label="Loại truyện"><div className={styles.typeCell}><span>{comicTypes.find((type) => type.value === manga.comicType)?.label ?? comicTypeLabels[normalizeComicType(manga.comicType)]}</span><button type="button" className={styles.typeEdit} aria-label={`Đổi loại truyện ${manga.title}`} onClick={() => setEditor({ kind: "classification", record: manga })}><Pencil size={13} />Đổi loại</button></div></td><td data-label="Trạng thái">{statusLabels[manga.status]}</td><td data-label="Thể loại">{manga.genres.map((genre) => genre.name).join(", ") || "Chưa có"}</td><td><div className={styles.actions}><button className="button secondary" onClick={() => setEditor({ kind: "chapters", record: manga })}>Quản lý chương</button><button className="button secondary" aria-label={`Sửa ${manga.title}`} onClick={() => setEditor({ kind: "manga", record: manga })}><Pencil size={17} />Sửa truyện</button><button className="button secondary" aria-label={`Đổi ảnh bìa ${manga.title}`} onClick={() => setEditor({ kind: "cover", record: manga })}><ImagePlus size={17} />Đổi ảnh bìa</button><button className={`icon-button ${styles.danger}`} aria-label={`Xóa ${manga.title}`} onClick={() => { setDeleteError(""); setDeletion({ kind: "manga", id: manga.id, title: manga.title }); }}><Trash2 size={17} /></button></div></td></tr>)}</tbody></table></div> : <EmptyState title={query || comicType ? "Không tìm thấy truyện phù hợp" : "Chưa có truyện"} description={query || comicType ? "Thử thay đổi từ khóa hoặc loại truyện." : "Chọn Tạo truyện để thêm truyện mới."} action={query || comicType ? "Xóa bộ lọc" : undefined} onAction={() => { setQuery(""); setComicType(""); }} /> : filteredGenres.length ? <div className={styles.tableWrap}><table className={styles.table}><caption className="sr-only">Quản lý thể loại</caption><thead><tr><th scope="col">Tên thể loại</th><th scope="col">Slug</th><th scope="col">Mô tả</th><th scope="col">Thao tác</th></tr></thead><tbody>{filteredGenres.map((genre) => <tr key={genre.id}><td><strong>{genre.name}</strong></td><td>{genre.slug}</td><td>{genre.description || "—"}</td><td><div className={styles.actions}><button className="icon-button" aria-label={`Sửa ${genre.name}`} onClick={() => setEditor({ kind: "genre", record: genre })}><Pencil size={17} /></button><button className={`icon-button ${styles.danger}`} aria-label={`Xóa ${genre.name}`} onClick={() => { setDeleteError(""); setDeletion({ kind: "genre", id: genre.id, title: genre.name }); }}><Trash2 size={17} /></button></div></td></tr>)}</tbody></table></div> : <EmptyState title="Chưa có thể loại phù hợp" />}
    {editor?.kind === "manga" && <Modal className={styles.dialog} title={editor.record ? `Sửa truyện: ${editor.record.title}` : "Tạo truyện mới"} onClose={closeEditor}><MangaEditor key={editor.record?.id ?? "new"} record={editor.record} genres={catalog.genres} onSaved={saved} onCoverSaved={changed} /></Modal>}
    {editor?.kind === "classification" && <Modal className={styles.dialog} title={`Đổi loại truyện: ${editor.record.title}`} onClose={closeEditor}><ClassificationEditor key={editor.record.id} record={editor.record} onSaved={saved} /></Modal>}
    {editor?.kind === "cover" && <Modal className={styles.dialog} title={`Đổi ảnh bìa: ${editor.record.title}`} onClose={closeEditor}><CoverEditor record={editor.record} onUpdated={changed} /></Modal>}
    {editor?.kind === "genre" && <Modal className={styles.dialog} title={editor.record ? "Sửa thể loại" : "Tạo thể loại"} onClose={closeEditor}><GenreEditor record={editor.record} onSaved={saved} /></Modal>}
    {editor?.kind === "chapters" && <Modal className={styles.dialog} title={`Chương · ${editor.record.title}`} onClose={closeEditor} closeDisabled={importBusy}><ChapterManager manga={editor.record} onChanged={changed} onImportBusyChange={setImportBusy} /></Modal>}
    {deletion && <Modal className={styles.dialog} title="Xác nhận xóa" onClose={() => { if (!deleting) setDeletion(null); }}><div className={styles.form}><p>Xóa <strong>{deletion.title}</strong>?</p><p className={styles.help}>{deletion.kind === "manga" ? "Truyện cùng các chương và trang trực thuộc sẽ bị xóa. Thao tác này không thể hoàn tác." : "Thể loại và liên kết thể loại trên các truyện sẽ bị xóa. Thao tác này không thể hoàn tác."}</p><Alert error={deleteError} /><div className={styles.actions}><button className="button secondary" disabled={deleting} onClick={() => setDeletion(null)}>Hủy</button><button className={`button primary ${styles.deleteButton}`} disabled={deleting} onClick={() => void remove()}>{deleting ? "Đang xóa…" : "Xóa vĩnh viễn"}</button></div></div></Modal>}
  </div>;
}

function ClassificationEditor({ record, onSaved }: { record: AdminManga; onSaved: () => void }) {
  const [value, setValue] = useState<string>(normalizeComicType(record.comicType));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const result = await saveAdminComicType(record.id, value);
      if (result.error) setError(result.error);
      else onSaved();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }
  return <form className={styles.form} onSubmit={save}><fieldset className={styles.formFields} disabled={busy}><ComicTypeField value={value} onChange={setValue} /><Alert error={error} /><Submit busy={busy} /></fieldset></form>;
}

function CoverEditor({ record, onUpdated, onBusyChange, disabled = false }: {
  record: AdminManga;
  onUpdated: (url: string) => void;
  onBusyChange?: (busy: boolean) => void;
  disabled?: boolean;
}) {
  const [mode, setMode] = useState<"file" | "url">("file");
  const [current, setCurrent] = useState(record.coverImage ?? "");
  const [url, setUrl] = useState(record.coverImage ?? "");
  const [preview, setPreview] = useState("");
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const validUrl = (() => { try { return ["http:", "https:"].includes(new URL(url).protocol); } catch { return false; } })();
  const shown = mode === "file" ? preview || current : validUrl ? url : current;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); onBusyChange?.(true); setError(""); setSuccess("");
    try {
      const result = await uploadAdminCover(record.id, form);
      if (result.error) setError(result.error);
      else if (result.data) {
        const next = result.data.coverImage ?? "";
        setCurrent(next); setUrl(next); setSuccess("Đã cập nhật ảnh bìa.");
        onUpdated(next);
      }
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); onBusyChange?.(false); }
  }

  return <section className={`${styles.form} ${styles.coverEditor}`} aria-label="Cập nhật ảnh bìa">
    <div className={styles.coverPreview}>
      <Cover key={shown} manga={{ title: record.title, cover: shown || null }} />
      <p>{success ? "Ảnh bìa đã cập nhật" : preview || mode === "url" && validUrl && url !== current ? "Xem trước bìa mới" : "Ảnh bìa hiện tại"}</p>
    </div>
    <form aria-label="Ảnh bìa truyện" onSubmit={save} className={styles.formFields}>
      <fieldset className={styles.formFields} disabled={busy || disabled}>
        <h3>Cập nhật ảnh bìa</h3>
        <div className={styles.actions} role="group" aria-label="Nguồn ảnh bìa">
          <button type="button" className={`button ${mode === "file" ? "primary" : "secondary"}`} aria-pressed={mode === "file"} onClick={() => { setMode("file"); setError(""); setSuccess(""); }}>Chọn ảnh từ máy</button>
          <button type="button" className={`button ${mode === "url" ? "primary" : "secondary"}`} aria-pressed={mode === "url"} onClick={() => { setMode("url"); setError(""); setSuccess(""); }}>Dùng đường dẫn ảnh</button>
        </div>
        {mode === "file" ? <><label>Ảnh bìa mới<input aria-label="Chọn ảnh bìa" name="coverImage" type="file" required accept="image/jpeg,image/png,image/webp" onChange={(event) => {
          const file = event.target.files?.[0]; setError(""); setSuccess("");
          if (!file) { setFileName(""); setPreview(""); return; }
          if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024 || !file.size) {
            setError("Chọn ảnh JPEG, PNG hoặc WebP, tối đa 5 MiB."); setFileName(""); setPreview(""); event.target.value = ""; return;
          }
          setFileName(file.name); setPreview(URL.createObjectURL(file));
        }} /></label><p className={styles.help}>JPEG, PNG hoặc WebP, tối đa 5 MiB. Chọn ảnh để xem trước, sau đó bấm Cập nhật ảnh bìa.</p></> : <label>Đường dẫn ảnh bìa<input name="coverUrl" type="url" required maxLength={500} placeholder="https://…" value={url} onChange={(event) => { setUrl(event.target.value); setError(""); setSuccess(""); }} /></label>}
        <Alert error={error} />
        {success && <p className={styles.success} role="status">{success}</p>}
        <button type="submit" className="button primary" disabled={busy || disabled || (mode === "file" ? !fileName : !validUrl)}><ImagePlus size={17} />{busy ? "Đang cập nhật…" : "Cập nhật ảnh bìa"}</button>
      </fieldset>
    </form>
  </section>;
}

function MangaEditor({ record: originalRecord, genres, onSaved, onCoverSaved }: { record?: AdminManga; genres: AdminGenre[]; onSaved: () => void; onCoverSaved: () => void }) {
  const [selectedType, setSelectedType] = useState<string>(normalizeComicType(originalRecord?.comicType));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [createdRecord, setCreatedRecord] = useState<AdminManga>();
  const record = originalRecord ?? createdRecord;
  const [coverMode, setCoverMode] = useState<"file" | "url">("file");
  const [coverPreview, setCoverPreview] = useState("");
  const coverInput = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (coverPreview) URL.revokeObjectURL(coverPreview); }, [coverPreview]);
  const [slug, setSlug] = useState(record?.slug ?? "");
  const [autoSlug, setAutoSlug] = useState(!record);
  const [coverBusy, setCoverBusy] = useState(false);
  const [coverUrl, setCoverUrl] = useState(record?.coverImage ?? "");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError("");
    try {
      const result = await saveAdminManga(record?.id ?? null, form);
      if (result.error) setError(result.error);
      else if (result.warning && result.data) {
        setCreatedRecord(result.data); setError(result.warning); onCoverSaved();
      } else onSaved();
    }
    catch (error) { setError(message(error)); } finally { setBusy(false); }
  }
  return <div className={styles.form}>
    <form aria-label="Thông tin truyện" onSubmit={save} className={styles.formFields}><fieldset disabled={busy || coverBusy} className={styles.formFields}>
      <ComicTypeField value={selectedType} onChange={setSelectedType} />
      <label>Tên truyện<input name="title" required maxLength={255} defaultValue={record?.title} onChange={(event) => { if (autoSlug) setSlug(slugify(event.target.value)); }} /></label>
      <label>Slug<input name="slug" required maxLength={255} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={slug} onChange={(event) => { setAutoSlug(false); setSlug(event.target.value); }} /></label>
      <label>Mô tả truyện<textarea name="description" rows={6} defaultValue={record?.description ?? ""} placeholder="Giới thiệu nội dung và câu chuyện…" /></label>
      <div className={styles.columns}><label>Tác giả<input name="author" maxLength={150} defaultValue={record?.author ?? ""} /></label><label>Họa sĩ<input name="artist" maxLength={150} defaultValue={record?.artist ?? ""} /></label></div>
      <div className={styles.columns}><label>Trạng thái<select name="status" defaultValue={record?.status ?? "ongoing"}>{Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label><label>Năm phát hành<input name="releaseYear" type="number" min={1} max={99999999} defaultValue={record?.releaseYear ?? ""} /></label></div>
      {!record && <section className={styles.formFields} aria-label="Ảnh bìa truyện mới">
        <div className={styles.actions} role="group" aria-label="Nguồn ảnh bìa">
          <button type="button" className={`button ${coverMode === "file" ? "primary" : "secondary"}`} aria-pressed={coverMode === "file"} onClick={() => { setCoverMode("file"); setError(""); coverInput.current?.click(); }}>Chọn ảnh từ máy</button>
          <button type="button" className={`button ${coverMode === "url" ? "primary" : "secondary"}`} aria-pressed={coverMode === "url"} onClick={() => { setCoverMode("url"); setCoverPreview(""); if (coverInput.current) coverInput.current.value = ""; setError(""); }}>Dùng đường dẫn ảnh</button>
        </div>
        <div hidden={coverMode !== "file"}>
          <label>Ảnh bìa<input ref={coverInput} disabled={coverMode !== "file"} aria-label="Chọn ảnh bìa truyện mới" name="coverFile" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
            const file = event.target.files?.[0]; setError("");
            if (!file) { setCoverPreview(""); return; }
            if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024 || !file.size) {
              setError("Chọn ảnh JPEG, PNG hoặc WebP, tối đa 5 MiB."); setCoverPreview(""); event.target.value = ""; return;
            }
            setCoverPreview(URL.createObjectURL(file));
          }} /></label>
          <p className={styles.help}>Chọn ảnh JPEG, PNG hoặc WebP từ máy, tối đa 5 MiB. Ảnh sẽ được tải lên khi tạo truyện.</p>
          {coverPreview && <div className={styles.coverPreview}><Cover key={coverPreview} manga={{ title: "Ảnh bìa đã chọn", cover: coverPreview }} /><p>Xem trước ảnh bìa</p></div>}
        </div>
      </section>}
      {(record || coverMode === "url") && <label>URL ảnh bìa<input name="coverImage" type="url" maxLength={500} value={coverUrl} onChange={(event) => setCoverUrl(event.target.value)} placeholder="https://…" /></label>}
      {record && <p className={styles.help}>Để trống URL hoặc năm phát hành sẽ giữ giá trị cũ; API chưa hỗ trợ xóa hai trường này.</p>}
      <label className={styles.check}><input type="checkbox" name="isFeatured" defaultChecked={record?.isFeatured} />Đánh dấu truyện nổi bật</label>
      <fieldset className={styles.genres}><legend>Thể loại</legend>{genres.length ? genres.map((genre) => <label className={styles.check} key={genre.id}><input type="checkbox" name="genreIds" value={genre.id} defaultChecked={record?.genres.some((item) => item.id === genre.id)} />{genre.name}</label>) : <p className={styles.help}>Chưa có thể loại. Bạn có thể tạo thể loại trong màn hình quản lý.</p>}</fieldset>
      <Alert error={error} /><Submit busy={busy} label={record ? "Lưu thay đổi" : "Tạo truyện"} />
    </fieldset></form>
    {record && <CoverEditor record={record} disabled={busy} onBusyChange={setCoverBusy} onUpdated={(url) => { setCoverUrl(url); onCoverSaved(); }} />}
  </div>;
}

function GenreEditor({ record, onSaved }: { record?: AdminGenre; onSaved: () => void }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [slug, setSlug] = useState(record?.slug ?? ""); const [autoSlug, setAutoSlug] = useState(!record);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError("");
    try { const result = await saveAdminGenre(record?.id ?? null, form); if (result.error) setError(result.error); else onSaved(); }
    catch (error) { setError(message(error)); } finally { setBusy(false); }
  }
  return <form onSubmit={save} className={styles.form}><fieldset className={styles.formFields} disabled={busy}><label>Tên thể loại<input name="name" required maxLength={100} defaultValue={record?.name} onChange={(event) => { if (autoSlug) setSlug(slugify(event.target.value)); }} /></label><label>Slug<input name="slug" required maxLength={100} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={slug} onChange={(event) => { setAutoSlug(false); setSlug(event.target.value); }} /></label><label>Mô tả<textarea name="description" rows={4} maxLength={5000} defaultValue={record?.description ?? ""} /></label><Alert error={error} /><Submit busy={busy} label={record ? "Lưu thay đổi" : "Tạo thể loại"} /></fieldset></form>;
}

function ChapterManager({ manga, onChanged, onImportBusyChange }: { manga: AdminManga; onChanged: () => void; onImportBusyChange: (busy: boolean) => void }) {
  const [importing, setImporting] = useState(false);
  const loader = useCallback(() => loadAdminChapters(manga.id), [manga.id]);
  const { data: chapters, loading, error, setError, reload } = useAdminData<AdminChapter[]>(loader, []);
  const [editing, setEditing] = useState<AdminChapter | "new" | null>(null);
  const [pages, setPages] = useState<AdminChapter | null>(null);
  const [deletion, setDeletion] = useState<AdminChapter | null>(null); const [busy, setBusy] = useState(false);
  async function remove() {
    if (!deletion) return; setBusy(true); setError("");
    try { const result = await deleteAdminRecord("chapter", deletion.id, manga.id); if (result.error) setError(result.error); else { setDeletion(null); void reload(); onChanged(); } }
    catch (error) { setError(message(error)); } finally { setBusy(false); }
  }
  if (importing) return <FolderImporter mangaId={manga.id} onBack={() => { setImporting(false); void reload(); }} onChanged={() => { void reload(); onChanged(); }} onBusyChange={onImportBusyChange} />;
  if (editing) return <ChapterEditor mangaId={manga.id} record={editing === "new" ? undefined : editing} onBusyChange={onImportBusyChange} onCancel={() => setEditing(null)} onSaved={() => { void reload(); onChanged(); }} />;
  if (pages) return <PageManager mangaId={manga.id} chapter={pages} onBusyChange={onImportBusyChange} onBack={() => setPages(null)} />;
  return <div className={styles.form}><div className={styles.actions}><button className="button primary" disabled={loading || !!error} onClick={() => setEditing("new")}><Plus size={16} />Tạo chương</button><button className="button secondary" disabled={loading || !!error} onClick={() => setImporting(true)}>Import thư mục</button><button className="button secondary" disabled={loading} onClick={() => void reload()}>Tải lại</button></div><Alert error={error} />
    {deletion && <div className={styles.confirm} role="alert"><p>Xóa chương <strong>{deletion.number}</strong> cùng toàn bộ trang ảnh? Không thể hoàn tác.</p><div className={styles.actions}><button className="button secondary" disabled={busy} onClick={() => setDeletion(null)}>Hủy</button><button className={`button primary ${styles.deleteButton}`} disabled={busy} onClick={() => void remove()}>{busy ? "Đang xóa…" : "Xóa chương"}</button></div></div>}
    {loading ? <p role="status">Đang tải chương…</p> : chapters.length ? <ul className={styles.chapterList}>{chapters.map((chapter) => <li key={chapter.id}><div><strong>Chương {chapter.number}</strong><small>{chapter.title || "Chưa có tiêu đề"} · {chapter.status === "published" ? "Đã xuất bản" : "Bản nháp"}</small></div><div className={styles.actions}>{chapter.status === "published" && <Link className="button secondary" href={chapterHref(manga.id, chapter.id)}>Đọc</Link>}<button className="button secondary" disabled={busy} onClick={() => setPages(chapter)}>Ảnh trang</button><button className="icon-button" disabled={busy} aria-label={`Sửa chương ${chapter.number}`} onClick={() => setEditing(chapter)}><Pencil size={16} /></button><button className={`icon-button ${styles.danger}`} disabled={busy} aria-label={`Xóa chương ${chapter.number}`} onClick={() => { setError(""); setDeletion(chapter); }}><Trash2 size={16} /></button></div></li>)}</ul> : !error && <p>Chưa có chương nào. Tạo chương và tải ảnh để bắt đầu.</p>}
  </div>;
}

function ChapterEditor({ mangaId, record, onSaved, onCancel, onBusyChange }: { mangaId: string; record?: AdminChapter; onSaved: () => void; onCancel: () => void; onBusyChange: (busy: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<string[]>([]);
  const [notice, setNotice] = useState<UploadNoticeState | null>(null);
  const [saved, setSaved] = useState<AdminChapter | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const pendingNumber = useRef("");
  const pendingFields = useRef({ title: "", status: "" });
  const submitting = useRef(false);
  useEffect(() => {
    if (!busy) return;
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [busy]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || notice?.state === "uncertain" || saved) return;
    const form = new FormData(event.currentTarget);
    pendingNumber.current = String(form.get("number") ?? "");
    pendingFields.current = { title: String(form.get("title") ?? "").trim(), status: String(form.get("status") ?? "") };
    submitting.current = true; setBusy(true); onBusyChange(true); setNotice({ state: "uploading", message: record ? "Đang lưu chương. Vui lòng giữ màn hình mở…" : `Đang gửi ${files.length} ảnh và chờ máy chủ xử lý chương ${pendingNumber.current}…` });
    try {
      const result = await saveAdminChapter(mangaId, record?.id ?? null, form);
      if (result.error) setNotice({ state: result.uncertain ? "uncertain" : "failed", message: result.error, failure: result });
      else if (result.data) {
        setSaved(result.data); setNotice({ state: "success", message: record ? `Đã lưu chương ${result.data.number}.` : `Đã tải ${files.length} ảnh cho chương ${result.data.number}. ${result.data.status === "published" ? "Chương đã được xuất bản." : "Chương đang ở bản nháp."}` }); onSaved();
      }
    } catch (error) { setNotice({ state: "uncertain", message: `${message(error)} Kiểm tra trên máy chủ trước khi gửi lại.` }); }
    finally { submitting.current = false; setBusy(false); onBusyChange(false); }
  }
  async function verify() {
    if (submitting.current) return;
    submitting.current = true; setBusy(true); onBusyChange(true);
    try {
      const result = await loadAdminChapters(mangaId);
      if (result.error) { setNotice({ state: "uncertain", message: result.error, failure: result }); return; }
      const chapter = result.data?.find((item) => record ? item.id === record.id : Number(item.number) === Number(pendingNumber.current));
      if (chapter && !record) {
        setSaved(chapter); setNotice({ state: "success", message: `Đã tìm thấy chương ${chapter.number} trên máy chủ. Không cần gửi lại.` }); onSaved();
      } else if (record && chapter) {
        const { title, status } = pendingFields.current;
        if ((chapter.title ?? "") === title && chapter.status === status && Number(chapter.number) === Number(pendingNumber.current)) {
          setSaved(chapter); setNotice({ state: "success", message: "Đã xác nhận thay đổi chương trên máy chủ." }); onSaved();
        } else setNotice({ state: "failed", message: "Máy chủ chưa có những thay đổi này. Bạn có thể thử lưu lại." });
      } else setNotice({ state: "failed", message: "Kiểm tra chưa thấy chương trên máy chủ. Bạn có thể thử tải lại." });
    } catch { setNotice({ state: "uncertain", message: "Chưa kết nối được máy chủ để xác nhận. Hãy kiểm tra lại trước khi tải lại." }); }
    finally { submitting.current = false; setBusy(false); onBusyChange(false); }
  }
  return <form ref={formRef} aria-label={record ? "Sửa chương" : "Upload chương mới"} className={styles.form} onSubmit={save}>
    <button type="button" className="text-link" disabled={busy} onClick={onCancel}>← Danh sách chương</button>
    <h3>{record ? "Sửa chương" : "Upload chương mới"}</h3>
    <UploadNotice notice={notice} />
    {saved ? <div className={styles.actions}>{saved.status === "published" && <Link className="button primary" href={chapterHref(mangaId, saved.id)}>Mở chương đã xuất bản ↗</Link>}<button type="button" className="button secondary" onClick={onCancel}>Về danh sách chương</button>{!record && <button type="button" className="button secondary" onClick={() => { setSaved(null); setNotice(null); setFiles([]); formRef.current?.reset(); }}>Upload chương khác</button>}</div> : <>
      <fieldset className={styles.formFields} disabled={busy || notice?.state === "uncertain"}>
        <label>Số chương<input name="number" required type="number" min="0.01" max="999999.99" step="0.01" defaultValue={record?.number} /></label>
        <label>Tiêu đề<input name="title" maxLength={255} defaultValue={record?.title ?? ""} /></label>
        {record ? <label>Trạng thái<select name="status" defaultValue={record.status}><option value="published">Đã xuất bản</option><option value="draft">Bản nháp</option></select></label> : <>
          <label>Ảnh trang truyện<input name="images" type="file" multiple required accept="image/jpeg,image/png,image/webp" onChange={(event) => { setNotice(null); setFiles(Array.from(event.target.files ?? []).map((file) => file.name).sort((a, b) => a.localeCompare(b, "en", { numeric: true }))); }} /></label>
          <p className={styles.help}>Chương mới được xuất bản khi tải thành công. Chọn 1–100 ảnh JPEG/PNG/WebP, tối đa 15 MiB/ảnh và tổng 80 MiB. Ảnh được xếp theo tên tệp.</p>
          {files.length > 0 && <details><summary>{files.length} ảnh đã chọn · xem toàn bộ tệp</summary><ol className={styles.fileList}>{files.map((file, index) => <li key={`${index}:${file}`}>{file}</li>)}</ol></details>}
        </>}
        <Submit busy={busy} label={record ? "Lưu chương" : notice?.state === "failed" ? "Thử upload lại" : "Upload và xuất bản chương"} />
      </fieldset>
      {notice?.state === "uncertain" && <button type="button" className="button secondary" disabled={busy} onClick={() => { void verify(); }}><RefreshCw size={15} />Kiểm tra kết quả trên máy chủ</button>}
    </>}
  </form>;
}

function PageManager({ mangaId, chapter, onBack, onBusyChange }: { mangaId: string; chapter: AdminChapter; onBack: () => void; onBusyChange: (busy: boolean) => void }) {
  const loader = useCallback(() => loadAdminPages(mangaId, chapter.id), [mangaId, chapter.id]);
  const { data: records, loading, error, setError, reload } = useAdminData<AdminPage[]>(loader, []);
  const pages = [...records].sort((a, b) => a.pageNumber - b.pageNumber);
  const [busy, setBusy] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<UploadNoticeState | null>(null);
  const nextPage = pages.length ? Math.max(...pages.map((page) => page.pageNumber)) + 1 : 1;
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = new FormData(event.currentTarget);
    const count = form.getAll("images").filter((file) => typeof file !== "string" && file.size > 0).length;
    setBusy(true); onBusyChange(true); setError(""); setUploadNotice({ state: "uploading", message: `Đang tải ${count} ảnh trang truyện. Vui lòng giữ màn hình mở…` });
    try {
      const result: AdminResult<AdminPage[]> = await uploadAdminPages(mangaId, chapter.id, form);
      if (result.error) setUploadNotice({ state: result.uncertain ? "uncertain" : "failed", message: result.error, failure: result });
      else { setUploadNotice({ state: "success", message: `Đã cập nhật ${result.data?.length ?? count} trang ảnh của chương ${chapter.number}.` }); await reload(); }
    } catch (error) { setUploadNotice({ state: "uncertain", message: `${message(error)} Hãy tải lại danh sách trang để kiểm tra kết quả.` }); }
    finally { setBusy(false); onBusyChange(false); }
  }
  return <div className={styles.form}><button className="text-link" disabled={busy} onClick={onBack}>← Danh sách chương</button><h3>Ảnh · Chương {chapter.number}</h3><Alert error={error} /><UploadNotice notice={uploadNotice} />
    {loading ? <p role="status">Đang tải danh sách ảnh…</p> : <><p>{pages.length} trang hiện có.</p><ol className={styles.pageList}>{pages.map((page) => <li key={`${page.pageNumber}:${page.url}`}><a href={page.url} target="_blank" rel="noopener noreferrer">Xem ảnh trang {page.pageNumber} ↗</a></li>)}</ol></>}
    <form className={styles.upload} onSubmit={upload}><fieldset className={styles.formFields} disabled={busy || loading}><h3>Tải thêm hoặc thay ảnh</h3><label>Trang bắt đầu<input key={nextPage} name="startPage" type="number" min={1} max={2147483647} required defaultValue={nextPage} /></label><label>Ảnh trang<input name="images" type="file" required multiple accept="image/jpeg,image/png,image/webp" /></label><label className={styles.check}><input type="checkbox" required />Tôi hiểu các ảnh trùng số trang sẽ bị thay thế.</label><p className={styles.help}>Ảnh xếp theo tên tệp, tối đa 15 MiB/ảnh, 100 ảnh và tổng 80 MiB/lần tải. Số trang đang có sẽ bị ghi đè; API chưa hỗ trợ xóa riêng từng trang.</p><Submit busy={busy} label="Tải ảnh trang" /></fieldset></form>
  </div>;
}
