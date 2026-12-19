"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { BookOpen, ImagePlus, Pencil, Plus, RefreshCw, Search, Tags, Trash2 } from "lucide-react";
import { deleteAdminRecord, loadAdminCatalog, saveAdminGenre, saveAdminManga, saveAdminComicType, saveAdminCoverUrl } from "@/lib/admin";
import { uploadAdminCover } from "@/lib/admin-upload";
import { useAuth } from "./auth-provider";
import type { AdminGenre, AdminManga } from "@/lib/admin-types";
import { mangaHref, statusLabels } from "@/lib/types";
import { useCatalog, useToast } from "./providers";
import { Cover, EmptyState } from "./ui";
import { Modal } from "./modal";
import { useAdminData } from "./use-admin-data";
import { useUploadWorkspace } from "./upload-workspace";
import { comicTypeLabels, isComicType, normalizeComicType } from "@/lib/comic-types.mjs";
import styles from "./admin.module.css";
import { ComicTypeField, ComicTypeFilters } from "./comic-types";

type Catalog = { mangas: AdminManga[]; genres: AdminGenre[] };
type Editor = { kind: "manga"; record?: AdminManga } | { kind: "genre"; record?: AdminGenre } | { kind: "cover" | "classification"; record: AdminManga };
type Deletion = { kind: "manga" | "genre"; id: string; title: string };
const slugify = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const message = (error: unknown) => error instanceof Error ? error.message : "Không thể hoàn tất yêu cầu. Vui lòng thử lại.";

function Alert({ error }: { error: string }) { return error ? <p className={styles.error} role="alert">{error}</p> : null; }
function Submit({ busy, label = "Lưu thay đổi" }: { busy: boolean; label?: string }) { return <button type="submit" className="button primary" disabled={busy}>{busy ? "Đang xử lý…" : label}</button>; }


export function AdminManager() {
  const router = useRouter();
  const params = useSearchParams();
  const { retry: refreshCatalog, comicTypes } = useCatalog();
  const toast = useToast();
  const { open, revision } = useUploadWorkspace();
  const { data: catalog, loading, error, reload } = useAdminData<Catalog>(loadAdminCatalog, { mangas: [], genres: [] }, revision);
  const [tab, setTab] = useState<"manga" | "genre">("manga");
  const [query, setQuery] = useState("");
  const [comicType, setComicType] = useState(isComicType(params.get("comicType")) ? params.get("comicType")! : "");
  const [localEditor, setEditor] = useState<Editor | null>(null);
  const requestedManga = catalog.mangas.find((manga) => manga.id === params.get("manga"));
  const editor: Editor | null = localEditor ?? (requestedManga
    ? { kind: params.get("action") === "cover" ? "cover" : "manga", record: requestedManga }
    : params.get("create") === "manga" ? { kind: "manga" } : null);
  const closeEditor = () => { setEditor(null); if (params.size) router.replace("/dashboard/manage", { scroll: false }); };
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
    {loading ? <p role="status" className={styles.notice}>Đang tải nội dung quản trị…</p> : error ? <EmptyState error title="Chưa thể tải nội dung" description={error} action="Thử lại" onAction={() => void reload()} /> : tab === "manga" ? filteredMangas.length ? <div className={styles.tableWrap}><table className={`${styles.table} ${styles.mangaTable}`}><caption className="sr-only">Quản lý truyện</caption><thead><tr><th scope="col">Truyện</th><th scope="col">Loại truyện</th><th scope="col">Trạng thái</th><th scope="col">Thể loại</th><th scope="col">Thao tác</th></tr></thead><tbody>{filteredMangas.map((manga) => <tr key={manga.id}><td><Link href={mangaHref(manga)} className={styles.manga}><Cover manga={{ title: manga.title, cover: manga.coverImage }} /><span><strong>{manga.title}</strong><small>{manga.author || "Chưa rõ tác giả"}{manga.isFeatured ? " · Nổi bật" : ""}</small></span></Link></td><td data-label="Loại truyện"><div className={styles.typeCell}><span>{comicTypes.find((type) => type.value === manga.comicType)?.label ?? comicTypeLabels[normalizeComicType(manga.comicType)]}</span><button type="button" className={styles.typeEdit} aria-label={`Đổi loại truyện ${manga.title}`} onClick={() => setEditor({ kind: "classification", record: manga })}><Pencil size={13} />Đổi loại</button></div></td><td data-label="Trạng thái">{statusLabels[manga.status]}</td><td data-label="Thể loại">{manga.genres.map((genre) => genre.name).join(", ") || "Chưa có"}</td><td><div className={styles.actions}><button className="button secondary" onClick={() => open(manga)}>Quản lý chương</button><button className="button secondary" aria-label={`Sửa ${manga.title}`} onClick={() => setEditor({ kind: "manga", record: manga })}><Pencil size={17} />Sửa truyện</button><button className="button secondary" aria-label={`Đổi ảnh bìa ${manga.title}`} onClick={() => setEditor({ kind: "cover", record: manga })}><ImagePlus size={17} />Đổi ảnh bìa</button><button className={`icon-button ${styles.danger}`} aria-label={`Xóa ${manga.title}`} onClick={() => { setDeleteError(""); setDeletion({ kind: "manga", id: manga.id, title: manga.title }); }}><Trash2 size={17} /></button></div></td></tr>)}</tbody></table></div> : <EmptyState title={query || comicType ? "Không tìm thấy truyện phù hợp" : "Chưa có truyện"} description={query || comicType ? "Thử thay đổi từ khóa hoặc loại truyện." : "Chọn Tạo truyện để thêm truyện mới."} action={query || comicType ? "Xóa bộ lọc" : undefined} onAction={() => { setQuery(""); setComicType(""); }} /> : filteredGenres.length ? <div className={styles.tableWrap}><table className={styles.table}><caption className="sr-only">Quản lý thể loại</caption><thead><tr><th scope="col">Tên thể loại</th><th scope="col">Slug</th><th scope="col">Mô tả</th><th scope="col">Thao tác</th></tr></thead><tbody>{filteredGenres.map((genre) => <tr key={genre.id}><td><strong>{genre.name}</strong></td><td>{genre.slug}</td><td>{genre.description || "—"}</td><td><div className={styles.actions}><button className="icon-button" aria-label={`Sửa ${genre.name}`} onClick={() => setEditor({ kind: "genre", record: genre })}><Pencil size={17} /></button><button className={`icon-button ${styles.danger}`} aria-label={`Xóa ${genre.name}`} onClick={() => { setDeleteError(""); setDeletion({ kind: "genre", id: genre.id, title: genre.name }); }}><Trash2 size={17} /></button></div></td></tr>)}</tbody></table></div> : <EmptyState title="Chưa có thể loại phù hợp" />}
    {editor?.kind === "manga" && <MangaEditorDialog key={editor.record?.id ?? "new"} record={editor.record} genres={catalog.genres} onClose={closeEditor} onSaved={saved} onCoverSaved={changed} />}
    {editor?.kind === "classification" && <Modal className={styles.dialog} title={`Đổi loại truyện: ${editor.record.title}`} onClose={closeEditor}><ClassificationEditor key={editor.record.id} record={editor.record} onSaved={saved} /></Modal>}
    {editor?.kind === "cover" && <Modal className={styles.dialog} title={`Đổi ảnh bìa: ${editor.record.title}`} onClose={closeEditor}><CoverEditor record={editor.record} onUpdated={changed} /></Modal>}
    {editor?.kind === "genre" && <Modal className={styles.dialog} title={editor.record ? "Sửa thể loại" : "Tạo thể loại"} onClose={closeEditor}><GenreEditor record={editor.record} onSaved={saved} /></Modal>}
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
  const { user } = useAuth();
  const owner = useRef(user?.id);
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
      const result = mode === "url" ? await saveAdminCoverUrl(record.id, String(form.get("coverUrl") ?? "")) : await uploadAdminCover(record.id, form, owner.current);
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

function MangaEditorDialog({ record, genres, onClose, onSaved, onCoverSaved }: {
  record?: AdminManga;
  genres: AdminGenre[];
  onClose: () => void;
  onSaved: () => void;
  onCoverSaved: () => void;
}) {
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!dirty && !busy) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [dirty, busy]);

  const requestClose = () => {
    if (busy) return;
    if (dirty && !window.confirm("Bạn đang có dữ liệu truyện chưa lưu. Đóng sẽ làm mất dữ liệu đã nhập. Bạn có chắc muốn đóng?")) return;
    onClose();
  };

  return <Modal className={styles.dialog} title={record ? `Sửa truyện: ${record.title}` : "Tạo truyện mới"} onClose={requestClose} closeDisabled={busy}>
    <div onChangeCapture={() => setDirty(true)}>
      <MangaEditor record={record} genres={genres} onSaved={onSaved} onCoverSaved={onCoverSaved} onBusyChange={setBusy} />
    </div>
  </Modal>;
}

function MangaEditor({ record: originalRecord, genres, onSaved, onCoverSaved, onBusyChange }: { record?: AdminManga; genres: AdminGenre[]; onSaved: () => void; onCoverSaved: () => void; onBusyChange: (busy: boolean) => void }) {
  const { user } = useAuth();
  const owner = useRef(user?.id);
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
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); onBusyChange(true); setError("");
    try {
      const cover = form.get("coverFile");
      form.delete("coverFile");
      const result = await saveAdminManga(record?.id ?? null, form);
      if (result.error) setError(result.error);
      else if (result.data) {
        if (cover && typeof cover !== "string" && cover.size) {
          // Remember the created manga before attempting its independent cover upload.
          setCreatedRecord(result.data);
          const payload = new FormData(); payload.set("coverImage", cover);
          const uploaded = await uploadAdminCover(result.data.id, payload, owner.current);
          if (uploaded.error) { setError(`Truyện đã được tạo. ${uploaded.error} Kiểm tra ảnh bìa hiện tại trước khi gửi lại.`); onCoverSaved(); return; }
        }
        onSaved();
      }
    }
    catch (error) { setError(message(error)); } finally { setBusy(false); onBusyChange(false); }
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
    {record && <CoverEditor record={record} disabled={busy} onBusyChange={(value) => { setCoverBusy(value); onBusyChange(value); }} onUpdated={(url) => { setCoverUrl(url); onCoverSaved(); }} />}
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
