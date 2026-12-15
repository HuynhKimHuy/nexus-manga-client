"use client";

import { AlertCircle, CheckCircle2, LoaderCircle, XCircle } from "lucide-react";
import type { AdminFailure } from "@/lib/admin-types";
import styles from "./admin.module.css";

export type UploadNoticeState = { state: "uploading" | "success" | "failed" | "uncertain"; message: string; failure?: AdminFailure };

export function UploadNotice({ notice }: { notice: UploadNoticeState | null }) {
  if (!notice) return null;
  const Icon = notice.state === "success" ? CheckCircle2 : notice.state === "uploading" ? LoaderCircle : notice.state === "uncertain" ? AlertCircle : XCircle;
  return <div className={styles.uploadNotice} data-state={notice.state} role={notice.state === "failed" || notice.state === "uncertain" ? "alert" : "status"}>
    <Icon size={20} className={notice.state === "uploading" ? "auth-spinner" : undefined} />
    <div><strong>{notice.state === "success" ? "Thành công" : notice.state === "uploading" ? "Đang upload" : notice.state === "uncertain" ? "Chưa xác nhận được kết quả" : "Upload thất bại"}</strong><p>{notice.message}</p>
      {notice.failure && (notice.failure.code || notice.failure.status || notice.failure.requestId) && <details><summary>Chi tiết lỗi</summary>{notice.failure.status && <p>HTTP: {notice.failure.status}</p>}{notice.failure.code && <p>Mã lỗi: {notice.failure.code}</p>}{notice.failure.requestId && <p>Mã yêu cầu: <code>{notice.failure.requestId}</code></p>}</details>}
    </div>
  </div>;
}
