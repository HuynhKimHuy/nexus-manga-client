"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { uploadAdminChapter, uploadAdminPages } from "@/lib/admin-upload";
import { deleteAdminRecord, loadAdminChapters, loadAdminPages, saveAdminChapter } from "@/lib/admin";
import type { AdminChapter, AdminManga, AdminPage, AdminResult } from "@/lib/admin-types";
import { chapterHref } from "@/lib/types";
import { FolderImporter, type UploadProgress } from "./folder-importer";
import { UploadNotice, type UploadNoticeState } from "./upload-notice";
import { useAdminData } from "./use-admin-data";
import { useAuth } from "./auth-provider";
import styles from "./admin.module.css";

const message = (error: unknown) => error instanceof Error ? error.message : "Không thể hoàn tất yêu cầu. Vui lòng thử lại.";
function Alert({ error }: { error: string }) { return error ? <p className={styles.error} role="alert">{error}</p> : null; }
function Submit({ busy, label }: { busy: boolean; label: string }) { return <button type="submit" className="button primary" disabled={busy}>{busy ? "Đang xử lý…" : label}</button>; }

export type ChapterWorkspaceTarget = { kind: "new" | "import" } | { kind: "edit" | "pages"; chapter: AdminChapter };

export function ChapterManager({ manga, onChanged, onImportBusyChange, onProgress, initialTarget }: { manga: AdminManga; onChanged: () => void; onImportBusyChange: (busy: boolean) => void; onProgress: (progress: UploadProgress) => void; initialTarget?: ChapterWorkspaceTarget }) {
  const [importing, setImporting] = useState(initialTarget?.kind === "import");
  const loader = useCallback(() => loadAdminChapters(manga.id), [manga.id]);
  const { data: chapters, loading, error, setError, reload } = useAdminData<AdminChapter[]>(loader, []);
  const [editing, setEditing] = useState<AdminChapter | "new" | null>(initialTarget?.kind === "new" ? "new" : initialTarget?.kind === "edit" ? initialTarget.chapter : null);
  const [pages, setPages] = useState<AdminChapter | null>(initialTarget?.kind === "pages" ? initialTarget.chapter : null);
  const [deletion, setDeletion] = useState<AdminChapter | null>(null); const [busy, setBusy] = useState(false);
  async function remove() {
    if (!deletion) return; setBusy(true); onImportBusyChange(true); setError("");
    try { const result = await deleteAdminRecord("chapter", deletion.id, manga.id); if (result.error) setError(result.error); else { setDeletion(null); void reload(); onChanged(); } }
    catch (error) { setError(message(error)); } finally { setBusy(false); onImportBusyChange(false); }
  }
  if (importing) return <FolderImporter onProgress={onProgress} mangaId={manga.id} onBack={() => { setImporting(false); void reload(); }} onChanged={() => { void reload(); onChanged(); }} onBusyChange={onImportBusyChange} />;
  if (editing) return <ChapterEditor mangaId={manga.id} record={editing === "new" ? undefined : editing} onBusyChange={onImportBusyChange} onCancel={() => setEditing(null)} onSaved={() => { void reload(); onChanged(); }} />;
  if (pages) return <PageManager mangaId={manga.id} chapter={pages} onBusyChange={onImportBusyChange} onBack={() => setPages(null)} />;
  return <div className={styles.form}><div className={styles.actions}><button className="button primary" disabled={loading || !!error} onClick={() => setEditing("new")}><Plus size={16} />Tạo chương</button><button className="button secondary" disabled={loading || !!error} onClick={() => setImporting(true)}>Import thư mục</button><button className="button secondary" disabled={loading} onClick={() => void reload()}>Tải lại</button></div><Alert error={error} />
    {deletion && <div className={styles.confirm} role="alert"><p>Xóa chương <strong>{deletion.number}</strong> cùng toàn bộ trang ảnh? Không thể hoàn tác.</p><div className={styles.actions}><button className="button secondary" disabled={busy} onClick={() => setDeletion(null)}>Hủy</button><button className={`button primary ${styles.deleteButton}`} disabled={busy} onClick={() => void remove()}>{busy ? "Đang xóa…" : "Xóa chương"}</button></div></div>}
    {loading ? <p role="status">Đang tải chương…</p> : chapters.length ? <ul className={styles.chapterList}>{chapters.map((chapter) => <li key={chapter.id}><div><strong>Chương {chapter.number}</strong><small>{chapter.title || "Chưa có tiêu đề"} · {chapter.status === "published" ? "Đã xuất bản" : "Bản nháp"}</small></div><div className={styles.actions}>{chapter.status === "published" && <Link className="button secondary" href={chapterHref(manga.id, chapter.id)}>Đọc</Link>}<button className="button secondary" disabled={busy} onClick={() => setPages(chapter)}>Ảnh trang</button><button className="icon-button" disabled={busy} aria-label={`Sửa chương ${chapter.number}`} onClick={() => setEditing(chapter)}><Pencil size={16} /></button><button className={`icon-button ${styles.danger}`} disabled={busy} aria-label={`Xóa chương ${chapter.number}`} onClick={() => { setError(""); setDeletion(chapter); }}><Trash2 size={16} /></button></div></li>)}</ul> : !error && <p>Chưa có chương nào. Tạo chương và tải ảnh để bắt đầu.</p>}
  </div>;
}

function ChapterEditor({ mangaId, record, onSaved, onCancel, onBusyChange }: { mangaId: string; record?: AdminChapter; onSaved: () => void; onCancel: () => void; onBusyChange: (busy: boolean) => void }) {
  const { user } = useAuth();
  const owner = useRef(user?.id);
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
    submitting.current = true; setBusy(true); onBusyChange(true); setNotice({ state: "uploading", message: record ? "Đang lưu chương. Bạn có thể thu gọn cửa sổ trong lúc chờ…" : `Đang gửi ${files.length} ảnh và chờ máy chủ xử lý chương ${pendingNumber.current}…` });
    try {
      const result = record ? await saveAdminChapter(mangaId, record.id, form, owner.current) : await uploadAdminChapter(mangaId, form, owner.current, { onProgress: (percent) => setNotice({ state: "uploading", message: percent < 100 ? `Đang gửi tệp: ${percent}%` : "Đã gửi tệp; đang chờ máy chủ xử lý…" }) });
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
      } else setNotice({ state: "uncertain", message: "Chưa thấy chương trên máy chủ; yêu cầu trước có thể vẫn đang xử lý. Tiếp tục kiểm tra kết quả trước khi gửi lại." });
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
  const { user } = useAuth();
  const owner = useRef(user?.id);
  const loader = useCallback(() => loadAdminPages(mangaId, chapter.id), [mangaId, chapter.id]);
  const { data: records, loading, error, setError, reload } = useAdminData<AdminPage[]>(loader, []);
  const pages = [...records].sort((a, b) => a.pageNumber - b.pageNumber);
  const [busy, setBusy] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<UploadNoticeState | null>(null);
  const nextPage = pages.length ? Math.max(...pages.map((page) => page.pageNumber)) + 1 : 1;
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy || uploadNotice?.state === "uncertain") return;
    const form = new FormData(event.currentTarget);
    const count = form.getAll("images").filter((file) => typeof file !== "string" && file.size > 0).length;
    setBusy(true); onBusyChange(true); setError(""); setUploadNotice({ state: "uploading", message: `Đang tải ${count} ảnh trang truyện. Bạn có thể thu gọn cửa sổ trong lúc chờ…` });
    try {
      const result: AdminResult<AdminPage[]> = await uploadAdminPages(mangaId, chapter.id, form, owner.current, { onProgress: (percent) => setUploadNotice({ state: "uploading", message: percent < 100 ? `Đang gửi tệp: ${percent}%` : "Đã gửi tệp; đang chờ máy chủ xử lý…" }) });
      if (result.error) setUploadNotice({ state: result.uncertain ? "uncertain" : "failed", message: result.error, failure: result });
      else { setUploadNotice({ state: "success", message: `Đã cập nhật ${result.data?.length ?? count} trang ảnh của chương ${chapter.number}.` }); await reload(); }
    } catch (error) { setUploadNotice({ state: "uncertain", message: `${message(error)} Hãy tải lại danh sách trang để kiểm tra kết quả.` }); }
    finally { setBusy(false); onBusyChange(false); }
  }
  return <div className={styles.form}><button className="text-link" disabled={busy} onClick={onBack}>← Danh sách chương</button><h3>Ảnh · Chương {chapter.number}</h3><Alert error={error} /><UploadNotice notice={uploadNotice} />
    {loading ? <p role="status">Đang tải danh sách ảnh…</p> : <><p>{pages.length} trang hiện có.</p><ol className={styles.pageList}>{pages.map((page) => <li key={`${page.pageNumber}:${page.url}`}><a href={page.url} target="_blank" rel="noopener noreferrer">Xem ảnh trang {page.pageNumber} ↗</a></li>)}</ol></>}
    <form className={styles.upload} onSubmit={upload}><fieldset className={styles.formFields} disabled={busy || loading || uploadNotice?.state === "uncertain"}><h3>Tải thêm ảnh trang</h3><label>Trang bắt đầu<input key={nextPage} name="startPage" type="number" min={1} max={2147483647} required defaultValue={nextPage} /></label><label>Ảnh trang<input name="images" type="file" required multiple accept="image/jpeg,image/png,image/webp" /></label><label className={styles.check}><input type="checkbox" required />Tôi hiểu chỉ được tải thêm vào số trang chưa tồn tại.</label><p className={styles.help}>Ảnh xếp theo tên tệp, tối đa 15 MiB/ảnh, 100 ảnh và tổng 80 MiB/lần tải. Chuyển chương sang bản nháp trước khi tải thêm. API không cho ghi đè số trang đã có và chưa hỗ trợ xóa riêng từng trang.</p><Submit busy={busy} label="Tải ảnh trang" /></fieldset></form>
  </div>;
}
