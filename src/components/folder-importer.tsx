"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, Clock3, Download, FileImage, FolderOpen, LoaderCircle, RefreshCw, Upload, XCircle } from "lucide-react";
import { loadAdminChapters } from "@/lib/admin";
import { uploadAdminChapter } from "@/lib/admin-upload";
import { imageType, scanFolder } from "@/lib/folder-import";
import { reconcileUploads, runUploadQueue, uploadCounts, type UploadEntries, type UploadState } from "@/lib/upload-queue";
import { chapterHref } from "@/lib/types";
import { useAuth } from "./auth-provider";
import styles from "./admin.module.css";

const labels: Record<UploadState, string> = { ready: "Chờ tải", uploading: "Đang tải", success: "Thành công", exists: "Đã tồn tại", failed: "Thất bại", uncertain: "Cần xác nhận" };
const icons = { ready: Clock3, uploading: LoaderCircle, success: CheckCircle2, exists: CheckCircle2, failed: XCircle, uncertain: AlertCircle };

export type UploadProgress = { processed: number; total: number; active?: string; issues: number };

export function FolderImporter({ mangaId, onBack, onChanged, onBusyChange, onProgress }: {
  mangaId: string; onBack: () => void; onChanged: () => void; onBusyChange: (busy: boolean) => void; onProgress: (progress: UploadProgress) => void;
}) {
  const { user, loading, sessionError, retry } = useAuth();
  const [owner] = useState(user?.id);
  const currentUser = useRef(user?.id);
  useEffect(() => {
    currentUser.current = sessionError ? undefined : user?.id;
  }, [user?.id, sessionError]);
  const input = useRef<HTMLInputElement>(null);
  const stop = useRef(false);
  const running = useRef(false);
  const mounted = useRef(true);
  const [scan, setScan] = useState<ReturnType<typeof scanFolder<File>>>();
  const [busy, setBusy] = useState(false);
  const [entries, setEntries] = useState<UploadEntries>({});
  const [error, setError] = useState("");
  const [summary, setSummary] = useState("");
  const [filter, setFilter] = useState("all");
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; stop.current = true; }; }, []);
  useEffect(() => { input.current?.setAttribute("webkitdirectory", ""); }, []);
  useEffect(() => {
    if (!busy) return;
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [busy]);

  async function run() {
    if (!scan || scan.problems.length || running.current || loading || sessionError || user?.id !== owner) return;
    running.current = true; stop.current = false; setBusy(true); onBusyChange(true); setError(""); setSummary("Đang kiểm tra chương đã có trước khi tải…");
    try {
      const result = await runUploadQueue({
        chapters: scan.chapters, entries,
        loadExisting: () => loadAdminChapters(mangaId),
        shouldStop: () => stop.current || currentUser.current !== owner,
        update: (next) => { if (mounted.current) setEntries(next); },
        upload: async (chapter) => {
          const payload = new FormData(); payload.set("number", chapter.number); payload.set("title", chapter.title.trim());
          if (chapter.archive) payload.set("archive", chapter.archive);
          else chapter.files.forEach((file, index) => {
            const type = imageType(file.name);
            const extension = type === "image/jpeg" ? "jpg" : type === "image/png" ? "png" : "webp";
            payload.append("images", new Blob([file], { type }), `${String(index + 1).padStart(6, "0")}.${extension}`);
          });
          return uploadAdminChapter(mangaId, payload, owner, { onProgress: (percent) => {
            if (mounted.current) setEntries((current) => ({ ...current, [chapter.number]: { state: "uploading", message: percent < 100 ? `Đang gửi tệp: ${percent}%` : "Đã gửi tệp; đang chờ máy chủ xử lý…" } }));
          } });
        },
      });
      if (!mounted.current) return;
      setEntries(result.entries);
      if (result.error) setError(result.error);
      const counts = uploadCounts(result.entries, scan.chapters.map((chapter) => chapter.number));
      setSummary(result.stopped ? "Đã dừng. Kết quả được giữ lại; có thể tiếp tục các chương còn lại." : counts.uncertain ? "Có chương chưa rõ kết quả. Kiểm tra trên máy chủ trước khi tải lại." : counts.ready ? "Lượt tải đã tạm dừng. Các chương đang chờ chưa được gửi; có thể tiếp tục sau khi khắc phục lỗi." : counts.failed ? "Đã xử lý xong. Một số chương thất bại; xem lý do bên dưới và thử lại khi đã khắc phục." : "Đã hoàn tất lượt tải. Xem kết quả của từng chương bên dưới.");
    } catch (error) {
      if (mounted.current) setError(error instanceof Error ? error.message : "Chưa hoàn tất upload. Kết quả các chương đã xử lý vẫn được giữ lại.");
    } finally {
      running.current = false;
      if (mounted.current) { setBusy(false); onBusyChange(false); onChanged(); }
    }
  }

  async function verify() {
    if (running.current) return;
    running.current = true; setBusy(true); onBusyChange(true); setError("");
    try {
      const result = await reconcileUploads(entries, () => loadAdminChapters(mangaId));
      if (!mounted.current) return;
      setEntries(result.entries);
      if (result.error) setError(result.error);
      else { setSummary("Đã kiểm tra kết quả trên máy chủ. Chương chưa rõ kết quả vẫn được giữ để tránh tải trùng."); onChanged(); }
    } catch { if (mounted.current) setError("Chưa kết nối được máy chủ để xác nhận. Kết quả cũ vẫn được giữ lại."); }
    finally { running.current = false; if (mounted.current) { setBusy(false); onBusyChange(false); } }
  }

  function downloadReport() {
    if (!scan) return;
    const report = ["KẾT QUẢ UPLOAD TRUYỆN", `Mã truyện: ${mangaId}`, `Thời gian: ${new Date().toISOString()}`, "", ...scan.chapters.map((chapter) => {
      const entry = entries[chapter.number] ?? { state: "ready" as const };
      return [`Chương ${chapter.number} — ${labels[entry.state]}`, `Nguồn: ${chapter.archive?.name ?? chapter.files.map((file) => file.name).join(", ")}`, entry.message, entry.status ? `HTTP: ${entry.status}` : "", entry.code ? `Mã lỗi: ${entry.code}` : "", entry.requestId ? `Mã yêu cầu: ${entry.requestId}` : "", entry.chapterId ? `Mã chương: ${entry.chapterId}` : ""].filter(Boolean).join("\n");
    })].join("\n\n");
    const url = URL.createObjectURL(new Blob([report], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `upload-${mangaId}.txt`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const chapters = scan?.chapters ?? [];
  const counts = uploadCounts(entries, chapters.map((chapter) => chapter.number));
  const processed = counts.success + counts.exists + counts.failed + counts.uncertain;
  const active = chapters.find((chapter) => entries[chapter.number]?.state === "uploading");
  useEffect(() => {
    onProgress({ processed, total: chapters.length, active: active?.number, issues: counts.failed + counts.uncertain });
  }, [onProgress, processed, chapters.length, active?.number, counts.failed, counts.uncertain]);
  const hasResults = Object.keys(entries).length > 0;
  const canRun = !loading && !sessionError && user?.id === owner && chapters.length > 0 && !scan?.problems.length && (counts.ready > 0 || counts.failed > 0);

  return <div className={styles.form}>
    <button className="text-link" disabled={busy} onClick={onBack}>← Danh sách chương</button>
    <div><h3>Upload truyện từ thư mục</h3><p className={styles.help}>Chọn thư mục truyện chứa Chương 1, Chương 2… hoặc các tệp Chương 1.cbz (cũng nhận Chapter 1 hoặc 1). Mỗi chương có kết quả riêng; chương đã tồn tại được bỏ qua.</p></div>
    <div className={styles.formFields}><label>Thư mục truyện<input ref={input} aria-label="Chọn thư mục truyện" type="file" multiple disabled={busy} onClick={(event) => { event.currentTarget.value = ""; }} onChange={(event) => {
      if (!event.target.files?.length) return;
      setScan(scanFolder(Array.from(event.target.files))); setEntries({}); setError(""); setSummary(""); setFilter("all");
    }} /></label></div>
    <p className={styles.help}>Ảnh JPEG/PNG/WebP: tối đa 100 ảnh, 15 MiB/ảnh và 80 MiB/chương. CBZ: tối đa 80 MiB/tệp. Có thể thu gọn cửa sổ và chuyển trang trong ứng dụng. Giữ tab trình duyệt mở khi tải; nút Dừng sẽ chờ chương hiện tại hoàn tất.</p>
    {scan && <>
      <div className={styles.importSummary}><FolderOpen size={20} /><strong>{chapters.length} chương</strong><span>{(chapters.reduce((sum, chapter) => sum + chapter.size, 0) / 1024 / 1024).toFixed(1)} MiB</span>{hasResults && <button type="button" className="text-link" onClick={downloadReport}><Download size={14} />Tải báo cáo</button>}</div>
      {scan.notices.map((notice) => <p className={styles.help} key={notice}>{notice}</p>)}
      {scan.ignoredFiles.length > 0 && <details className={styles.resultDetails}><summary>Xem {scan.ignoredFiles.length} tệp được bỏ qua</summary><ol className={styles.fileList}>{scan.ignoredFiles.map((file, index) => <li key={`${index}:${file}`}>{file}</li>)}</ol></details>}
      {scan.problems.length > 0 && <div className={styles.error} role="alert"><strong>Chưa thể tải: cần sửa các mục sau</strong><ul>{scan.problems.map((problem, index) => <li key={index}>{problem}</li>)}</ul></div>}
      <div className={styles.importCounters} aria-label="Thống kê kết quả upload"><span><strong>{counts.success}</strong>Thành công</span><span><strong>{counts.exists}</strong>Đã tồn tại</span><span><strong>{counts.failed}</strong>Thất bại</span><span><strong>{counts.uncertain}</strong>Cần xác nhận</span><span><strong>{counts.ready}</strong>Chờ tải</span></div>
      <div className={styles.importProgress}><div><span>{active ? `Đang tải chương ${active.number} · chờ máy chủ xử lý` : `${processed}/${chapters.length} chương đã xử lý`}</span><span>{processed}/{chapters.length}</span></div><progress aria-label="Số chương đã xử lý" value={processed} max={Math.max(1, chapters.length)} /></div>
      <label className={styles.resultFilter}>Hiển thị kết quả<select aria-label="Lọc kết quả upload" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">Tất cả chương</option><option value="failed">Thất bại</option><option value="uncertain">Cần xác nhận</option><option value="success">Thành công</option><option value="ready">Chờ tải</option><option value="exists">Đã tồn tại</option></select></label>
      <ol className={styles.importResults}>{chapters.filter((chapter) => filter === "all" || (entries[chapter.number]?.state ?? "ready") === filter).map((chapter) => {
        const entry = entries[chapter.number] ?? { state: "ready" as const };
        const Icon = icons[entry.state];
        return <li key={chapter.number} data-state={entry.state}>
          <details className={styles.chapterResult} open={entry.state === "failed" || entry.state === "uncertain"}>
            <summary className={styles.resultHeader}>
              <strong>Chương {chapter.number}</strong>
              <span className={styles.resultSource} title={chapter.archive?.name ?? `${chapter.files.length} ảnh`}>{chapter.archive?.name ?? `${chapter.files.length} ảnh`} · {(chapter.size / 1024 / 1024).toFixed(1)} MiB</span>
              <span className={styles.resultBadge} title={entry.message}><Icon size={13} className={entry.state === "uploading" ? "auth-spinner" : undefined} />{labels[entry.state]}</span>
              {entry.chapterId && entry.published && <Link className="text-link" href={chapterHref(mangaId, entry.chapterId)} aria-label={`Mở chương ${chapter.number} đã xuất bản`}>Mở ↗</Link>}
              <ChevronDown size={14} className={styles.resultChevron} aria-hidden="true" />
            </summary>
            <div className={styles.resultBody}>
              <p className={styles.help}><FileImage size={13} /> {chapter.archive?.name ?? `${chapter.files.length} ảnh`} · {(chapter.size / 1024 / 1024).toFixed(1)} MiB</p>
              {entry.message && <p className={styles.resultMessage}>{entry.message}</p>}
              {(entry.code || entry.status || entry.requestId) && <details className={styles.resultDetails}><summary>Chi tiết lỗi</summary>{entry.status && <p>HTTP: {entry.status}</p>}{entry.code && <p>Mã lỗi: {entry.code}</p>}{entry.requestId && <p>Mã yêu cầu: <code>{entry.requestId}</code></p>}</details>}
              {!chapter.archive && <details className={styles.resultDetails}><summary>Xem {chapter.files.length} tệp và thứ tự ảnh</summary><ol className={styles.fileList}>{chapter.files.map((file) => <li key={file.webkitRelativePath}>{file.name}</li>)}</ol></details>}
            </div>
          </details>
        </li>;
      })}</ol>
      <div className={styles.actions}><button className="button primary" disabled={busy || !canRun} onClick={() => { void run(); }}><Upload size={16} />{busy ? "Đang xử lý…" : hasResults ? "Tải tiếp / thử lại chương lỗi" : "Upload và xuất bản"}</button>{counts.uncertain > 0 && <button className="button secondary" disabled={busy} onClick={() => { void verify(); }}><RefreshCw size={15} />Kiểm tra kết quả trên máy chủ</button>}{busy && <button className="button secondary" onClick={() => { stop.current = true; setSummary("Đang chờ chương hiện tại hoàn tất để dừng…"); }}>Dừng sau chương này</button>}</div>
    </>}
    {Object.values(entries).some((entry) => entry.status === 401) && <p className={styles.error} role="alert">Phiên đăng nhập đã hết hạn. <Link href="/profile" onClick={retry}>Đăng nhập lại</Link>, sau đó mở cửa sổ này để tiếp tục. Tiến độ được giữ trong tab hiện tại.</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    <p className={styles.help} role="status" aria-live="polite">{summary}</p>
  </div>;
}
