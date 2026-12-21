"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, ChevronUp, LoaderCircle, Upload, X } from "lucide-react";
import type { AdminManga } from "@/lib/admin-types";
import { ChapterManager, type ChapterWorkspaceTarget } from "./chapter-manager";
import type { UploadProgress } from "./folder-importer";
import { useCatalog } from "./providers";
import { useAuth } from "./auth-provider";
import { usePageUploads } from "./use-page-uploads";
import styles from "./upload-workspace.module.css";

type Task = { key: string; manga: AdminManga; owner: string; target?: ChapterWorkspaceTarget; busy: boolean; hasRun: boolean; progress: UploadProgress };
interface Workspace {
  open: (manga: AdminManga, target?: ChapterWorkspaceTarget) => void;
  revision: number;
  changed: () => void;
  tasks: Task[];
  pageUploads: ReturnType<typeof usePageUploads>;
  expand: (key: string) => void;
}
const WorkspaceContext = createContext<Workspace | null>(null);
export function useUploadWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error("UploadWorkspaceProvider is required");
  return context;
}

export function UploadWorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { retry } = useCatalog();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const changed = useCallback(() => { retry(); setRevision((current) => current + 1); }, [retry]);
  const pageUploads = usePageUploads(user?.id, changed);
  const updateTask = useCallback((key: string, change: Partial<Task>) => {
    setTasks((current) => current.map((task) => task.key === key ? { ...task, ...change } : task));
  }, []);
  function open(manga: AdminManga, target?: ChapterWorkspaceTarget) {
    if (!user) return;
    const suffix = target ? `${target.kind}${"chapter" in target ? `:${target.chapter.id}` : ""}` : "manager";
    const key = `${user.id}:${manga.id}:${suffix}`;
    setTasks((current) => current.some((task) => task.key === key) ? current : [...current, { key, manga, owner: user.id, target, busy: false, hasRun: false, progress: { processed: 0, total: 0, issues: 0 } }]);
    setExpanded(key);
  }
  const busy = pageUploads.busy || tasks.some((task) => task.busy);
  useEffect(() => {
    if (!busy) return;
    const guard = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [busy]);
  return <WorkspaceContext.Provider value={{ open, revision, changed, tasks: tasks.filter((task) => task.owner === user?.id), pageUploads, expand: setExpanded }}>
    {children}
    <aside className={styles.workspace} aria-label="Cửa sổ cập nhật truyện">
      {pageUploads.jobs.filter((job) => job.state !== "ready").map((job) => <section className={styles.pageJob} key={`${job.owner}:${job.manga.id}:${job.chapter.id}`} aria-label={`Tải ảnh ${job.manga.title} chương ${job.chapter.number}`}>
        <div><Upload size={17} /><Link href={`/dashboard/manage/${job.manga.id}?chapter=${job.chapter.id}`}><strong>{job.manga.title} · Chương {job.chapter.number}</strong><small role="status">{job.message}</small></Link></div>
        {job.state === "uploading" && <progress max={100} value={job.percent} aria-label="Tiến trình tải ảnh" />}
        {job.state === "uncertain" ? <button className="text-link" onClick={() => void pageUploads.verify(job.manga.id, job.chapter.id)}>Kiểm tra kết quả</button> : job.state !== "uploading" && <button className="icon-button" aria-label="Đóng kết quả tải ảnh" onClick={() => pageUploads.dismiss(job.manga.id, job.chapter.id)}><X size={16} /></button>}
      </section>)}
      {tasks.map((task) => <UploadWindow key={task.key} task={task} hidden={task.owner !== user?.id} expanded={expanded === task.key}
        onToggle={() => setExpanded((current) => current === task.key ? null : task.key)} updateTask={updateTask}
        onClose={() => setTasks((current) => current.filter((item) => item.key !== task.key))} onChanged={changed} />)}
    </aside>
  </WorkspaceContext.Provider>;
}

export function UploadQueueSummary() {
  const { tasks, pageUploads, expand } = useUploadWorkspace();
  const count = tasks.length + pageUploads.jobs.length;
  return <section className={styles.queueSummary} aria-label="Hàng đợi tải lên"><Upload size={18} /><strong>Hàng đợi tải lên</strong>{!count ? <span>Không có lượt tải đang chạy</span> : <div>{tasks.map((task) => <button key={task.key} onClick={() => expand(task.key)}>{task.manga.title}{task.busy ? " · đang xử lý" : " · mở lượt tải"}</button>)}{pageUploads.jobs.map((job) => <Link key={`${job.manga.id}:${job.chapter.id}`} href={`/dashboard/manage/${job.manga.id}?chapter=${job.chapter.id}`}>Chương {job.chapter.number} · {job.state === "ready" ? `${job.files.length} ảnh đã chọn` : job.message}</Link>)}</div>}</section>;
}

function UploadWindow({ task, hidden, expanded, onToggle, onClose, onChanged, updateTask }: {
  task: Task; hidden: boolean; expanded: boolean; onToggle: () => void; onClose: () => void; onChanged: () => void; updateTask: (key: string, patch: Partial<Task>) => void;
}) {
  const { manga, busy, progress, hasRun } = task;
  const heading = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (expanded) heading.current?.focus(); }, [expanded]);
  const setProgress = useCallback((value: UploadProgress) => updateTask(task.key, { progress: value }), [task.key, updateTask]);
  const setBusy = useCallback((value: boolean) => updateTask(task.key, { busy: value, ...(value ? { hasRun: true } : {}) }), [task.key, updateTask]);
  const complete = progress.total > 0 && progress.processed === progress.total && !progress.issues;
  const status = busy ? progress.active ? `Đang tải chương ${progress.active}` : "Đang xử lý…"
    : progress.issues ? `${progress.issues} chương cần kiểm tra`
    : complete ? "Đã xử lý xong" : hasRun ? "Đã xử lý · mở để xem kết quả" : "Quản lý chương";
  const Icon = busy ? LoaderCircle : progress.issues ? AlertCircle : complete ? CheckCircle2 : Upload;
  return <section hidden={hidden} style={hidden ? { display: "none" } : undefined} className={`${styles.window} ${expanded ? styles.expanded : ""}`} aria-label={`Cập nhật ${manga.title}`}>
    <div className={styles.header}><button ref={heading} type="button" className={styles.toggle} onClick={onToggle} aria-expanded={expanded} aria-controls={`upload-body-${task.key}`}><Icon size={19} className={busy ? "auth-spinner" : undefined} /><span><strong>{manga.title}</strong><small role="status">{status}{progress.total > 0 ? ` · ${progress.processed}/${progress.total} chương` : ""}</small></span>{expanded ? <ChevronDown size={18} /> : <ChevronUp size={18} />}</button><button type="button" className="icon-button" aria-label={`Đóng cửa sổ ${manga.title}`} title={busy ? "Thu gọn để tiếp tục chạy nền" : "Đóng cửa sổ"} disabled={busy} onClick={onClose}><X size={17} /></button></div>
    {progress.total > 0 && <progress className={styles.progress} value={progress.processed} max={progress.total} aria-label={`Tiến trình ${manga.title}`} />}
    <div id={`upload-body-${task.key}`} hidden={!expanded} className={styles.body} onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onToggle(); heading.current?.focus(); } }}><div className={styles.tip}><span>Bạn có thể thu gọn cửa sổ và làm việc khác. Giữ tab trình duyệt mở khi đang tải.</span><button type="button" className="text-link" onClick={() => { onToggle(); heading.current?.focus(); }}>Thu gọn</button></div><ChapterManager manga={manga} initialTarget={task.target} onChanged={onChanged} onProgress={setProgress} onImportBusyChange={setBusy} /></div>
  </section>;
}
