"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ImagePlus } from "lucide-react";
import { saveAdminGenre, saveAdminManga, saveAdminComicType, saveAdminCoverUrl } from "@/lib/admin";
import { uploadAdminCover } from "@/lib/admin-upload";
import type { AdminGenre, AdminManga } from "@/lib/admin-types";
import { statusLabels } from "@/lib/types";
import { normalizeComicType } from "@/lib/comic-types.mjs";
import { useAuth } from "./auth-provider";
import { ComicTypeField } from "./comic-types";
import { Modal } from "./modal";
import { Cover } from "./ui";
import styles from "./admin.module.css";

const slugify = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const message = (error: unknown) => error instanceof Error ? error.message : "Không thể hoàn tất yêu cầu. Vui lòng thử lại.";
function Alert({ error }: { error: string }) { return error ? <p className={styles.error} role="alert">{error}</p> : null; }
function Submit({ busy, label = "Lưu thay đổi" }: { busy: boolean; label?: string }) { return <button type="submit" className="button primary" disabled={busy}>{busy ? "Đang xử lý…" : label}</button>; }

export function ClassificationEditor({ record, onSaved }: { record: AdminManga; onSaved: () => void }) {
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

export function CoverEditor({ record, onUpdated, onBusyChange, disabled = false }: {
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

export function MangaEditorDialog({ record, genres, onClose, onSaved, onCoverSaved }: {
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

export function GenreEditor({ record, onSaved }: { record?: AdminGenre; onSaved: () => void }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [slug, setSlug] = useState(record?.slug ?? ""); const [autoSlug, setAutoSlug] = useState(!record);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError("");
    try { const result = await saveAdminGenre(record?.id ?? null, form); if (result.error) setError(result.error); else onSaved(); }
    catch (error) { setError(message(error)); } finally { setBusy(false); }
  }
  return <form onSubmit={save} className={styles.form}><fieldset className={styles.formFields} disabled={busy}><label>Tên thể loại<input name="name" required maxLength={100} defaultValue={record?.name} onChange={(event) => { if (autoSlug) setSlug(slugify(event.target.value)); }} /></label><label>Slug<input name="slug" required maxLength={100} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={slug} onChange={(event) => { setAutoSlug(false); setSlug(event.target.value); }} /></label><label>Mô tả<textarea name="description" rows={4} maxLength={5000} defaultValue={record?.description ?? ""} /></label><Alert error={error} /><Submit busy={busy} label={record ? "Lưu thay đổi" : "Tạo thể loại"} /></fieldset></form>;
}
