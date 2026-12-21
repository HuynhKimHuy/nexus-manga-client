"use client";

import { useRef, useState } from "react";
import { uploadAdminPages } from "@/lib/admin-upload";
import { loadAdminPages } from "@/lib/admin";
import type { AdminChapter, AdminFailure, AdminManga } from "@/lib/admin-types";

export interface PageUpload {
  owner: string; manga: AdminManga; chapter: AdminChapter;
  files: File[]; startPage: string; confirmed: boolean;
  state: "ready" | "uploading" | "uncertain" | "failed" | "success";
  message: string; percent: number; failure?: AdminFailure;
}

// File objects and pending requests live above route pages. Navigating away or
// selecting another chapter never recreates a request or loses its source files.
export function usePageUploads(owner: string | undefined, onChanged: () => void) {
  const [allJobs, setAllJobs] = useState<Record<string, PageUpload>>({});
  const current = useRef(allJobs);
  const active = useRef(new Set<string>());
  const keyFor = (mangaId: string, chapterId: string) => `${owner}:${mangaId}:${chapterId}`;
  function patch(key: string, change: Partial<PageUpload>) {
    current.current = { ...current.current, [key]: { ...current.current[key], ...change } };
    setAllJobs(current.current);
  }
  function setDraft(manga: AdminManga, chapter: AdminChapter, defaults: string, change: Partial<Pick<PageUpload, "files" | "startPage" | "confirmed">>) {
    if (!owner) return;
    const key = keyFor(manga.id, chapter.id);
    const previous = current.current[key];
    if (active.current.has(key) || previous?.state === "uncertain") return;
    patch(key, { owner, manga, chapter, files: previous?.files ?? [], startPage: previous?.startPage ?? defaults, confirmed: previous?.confirmed ?? false, state: "ready", message: "", percent: 0, ...change });
  }
  async function upload(mangaId: string, chapterId: string) {
    const key = keyFor(mangaId, chapterId);
    const job = current.current[key];
    if (!owner || !job || active.current.has(key) || job.state === "uncertain" || !job.confirmed) return;
    active.current.add(key);
    patch(key, { state: "uploading", message: "Đang gửi ảnh trang…", percent: 0, failure: undefined });
    const form = new FormData();
    form.set("startPage", job.startPage);
    job.files.forEach((file) => form.append("images", file));
    try {
      const result = await uploadAdminPages(mangaId, chapterId, form, owner, { onProgress: (percent) => patch(key, { percent, message: percent < 100 ? `Đang gửi ảnh: ${percent}%` : "Đã gửi tệp; đang chờ máy chủ xử lý…" }) });
      if (result.error) patch(key, { state: result.uncertain ? "uncertain" : "failed", message: result.error, failure: result });
      else if (result.data) {
        patch(key, { state: "success", message: `Đã tải ${result.data.length} trang ảnh.`, files: [], confirmed: false, startPage: String(Number(job.startPage) + job.files.length), percent: 100 });
        onChanged();
      }
    } catch {
      patch(key, { state: "uncertain", message: "Kết nối bị gián đoạn. Kiểm tra kết quả trên máy chủ trước khi gửi lại." });
    } finally { active.current.delete(key); }
  }
  async function verify(mangaId: string, chapterId: string) {
    const key = keyFor(mangaId, chapterId);
    const job = current.current[key];
    if (!job || job.state !== "uncertain" || active.current.has(key)) return;
    active.current.add(key);
    patch(key, { message: "Đang kiểm tra các số trang trên máy chủ…" });
    try {
      const result = await loadAdminPages(mangaId, chapterId);
      if (result.error || !result.data) { patch(key, { message: result.error || "Chưa thể kiểm tra ảnh trang." }); return; }
      const positions = new Set(result.data.map((page) => page.pageNumber));
      const exists = job.files.length > 0 && job.files.every((_, index) => positions.has(Number(job.startPage) + index));
      if (exists) {
        patch(key, { state: "success", files: [], confirmed: false, message: "Các số trang đã tồn tại trên máy chủ. Kiểm tra ảnh đã tải; không gửi lại.", startPage: String(Number(job.startPage) + job.files.length), percent: 100 });
        onChanged();
      } else patch(key, { message: "Chưa xác nhận được đủ trang trên máy chủ. Giữ lượt tải này và kiểm tra lại; không tự động gửi lại." });
    } catch { patch(key, { message: "Chưa kết nối được máy chủ để kiểm tra. Vui lòng thử kiểm tra lại." }); }
    finally { active.current.delete(key); }
  }
  function dismiss(mangaId: string, chapterId: string) {
    const key = keyFor(mangaId, chapterId);
    if (active.current.has(key) || current.current[key]?.state === "uncertain") return;
    const next = { ...current.current }; delete next[key]; current.current = next; setAllJobs(next);
  }
  const jobs = Object.values(allJobs).filter((job) => job.owner === owner);
  return { jobs, setDraft, upload, verify, dismiss, busy: Object.values(allJobs).some((job) => job.state === "uploading") };
}
