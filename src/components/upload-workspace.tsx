"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, ChevronUp, LoaderCircle, Upload, X } from "lucide-react";
import type { AdminManga } from "@/lib/admin-types";
import { ChapterManager } from "./chapter-manager";
import type { UploadProgress } from "./folder-importer";
import { useCatalog } from "./providers";
import { useAuth } from "./auth-provider";
import styles from "./upload-workspace.module.css";

const WorkspaceContext = createContext<{ open: (manga: AdminManga) => void; revision: number } | null>(null);

export function useUploadWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error("UploadWorkspaceProvider is required");
  return context;
}

export function UploadWorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { retry } = useCatalog();
  const [tasks, setTasks] = useState<{ manga: AdminManga; owner: string }[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  function open(manga: AdminManga) {
    if (!user) return;
    setTasks((current) => current.some((task) => task.manga.id === manga.id && task.owner === user.id)
      ? current : [...current, { manga, owner: user.id }]);
    setExpanded(manga.id);
  }
  return <WorkspaceContext.Provider value={{ open, revision }}>
    {children}
    <aside className={styles.workspace} aria-label="Cửa sổ cập nhật truyện">
      {tasks.map(({ manga, owner }) => <UploadWindow key={`${owner}:${manga.id}`} manga={manga} hidden={owner !== user?.id} expanded={expanded === manga.id}
        onToggle={() => setExpanded((current) => current === manga.id ? null : manga.id)}
        onClose={() => setTasks((current) => current.filter((task) => task.manga.id !== manga.id || task.owner !== owner))}
        onChanged={() => { retry(); setRevision((current) => current + 1); }} />)}
    </aside>
  </WorkspaceContext.Provider>;
}

function UploadWindow({ manga, hidden, expanded, onToggle, onClose, onChanged }: {
  manga: AdminManga; hidden: boolean; expanded: boolean; onToggle: () => void; onClose: () => void; onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<UploadProgress>({ processed: 0, total: 0, issues: 0 });
  const [hasRun, setHasRun] = useState(false);
  const heading = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!busy) return;
    const guard = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [busy]);
  useEffect(() => { if (expanded) heading.current?.focus(); }, [expanded]);
  const complete = progress.total > 0 && progress.processed === progress.total && !progress.issues;
  const status = busy ? progress.active ? `Đang tải chương ${progress.active}` : "Đang xử lý…"
    : progress.issues ? `${progress.issues} chương cần kiểm tra`
    : progress.total && progress.processed === progress.total ? "Đã xử lý xong"
    : hasRun ? "Đã xử lý · mở để xem kết quả" : "Quản lý chương";
  const Icon = busy ? LoaderCircle : progress.issues ? AlertCircle : complete ? CheckCircle2 : Upload;
  return <section hidden={hidden} style={hidden ? { display: "none" } : undefined} className={`${styles.window} ${expanded ? styles.expanded : ""}`} aria-label={`Cập nhật ${manga.title}`}>
    <div className={styles.header}>
      <button ref={heading} type="button" className={styles.toggle} onClick={onToggle} aria-expanded={expanded} aria-controls={`upload-body-${manga.id}`}>
        <Icon size={19} className={busy ? "auth-spinner" : undefined} />
        <span><strong>{manga.title}</strong><small role="status">{status}{progress.total > 0 ? ` · ${progress.processed}/${progress.total} chương` : ""}</small></span>
        {expanded ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
      </button>
      <button type="button" className="icon-button" aria-label={`Đóng cửa sổ ${manga.title}`} title={busy ? "Thu gọn để tiếp tục chạy nền" : "Đóng cửa sổ"} disabled={busy} onClick={onClose}><X size={17} /></button>
    </div>
    {progress.total > 0 && <progress className={styles.progress} value={progress.processed} max={progress.total} aria-label={`Tiến trình ${manga.title}`} />}
    <div id={`upload-body-${manga.id}`} hidden={!expanded} className={styles.body} onKeyDown={(event) => {
      if (event.key === "Escape") { event.stopPropagation(); onToggle(); heading.current?.focus(); }
    }}>
      <div className={styles.tip}><span>Bạn có thể thu gọn cửa sổ và làm việc khác. Giữ tab trình duyệt mở khi đang tải.</span><button type="button" className="text-link" onClick={() => { onToggle(); heading.current?.focus(); }}>Thu gọn</button></div>
      <ChapterManager manga={manga} onChanged={onChanged} onProgress={setProgress} onImportBusyChange={(value) => { setBusy(value); if (value) setHasRun(true); }} />
    </div>
  </section>;
}
