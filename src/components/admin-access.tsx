"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "./auth-provider";
import { EmptyState, PageSkeleton } from "./ui";
import { DashboardShell } from "./dashboard-shell";
import styles from "./dashboard-shell.module.css";

export function AdminAccess({ children }: { children: React.ReactNode }) {
  const { user, loading, sessionError, retry } = useAuth();
  if (loading || sessionError || !user || user.role?.toUpperCase() !== "ADMIN") return <div className={styles.gate}>
    <Link href="/"><ArrowLeft size={15} />Về Nexus Manga</Link>
    {loading ? <PageSkeleton /> : sessionError ? <EmptyState error title="Chưa thể xác minh quyền truy cập" description={sessionError} action="Thử lại" onAction={retry} /> : !user ? <EmptyState title="Đăng nhập quản trị viên" description="Dashboard chỉ dành cho tài khoản admin." action="Đăng nhập" href="/profile" /> : <EmptyState error title="Bạn không có quyền truy cập" description="Chỉ tài khoản admin được vào dashboard và quản lý nội dung." action="Về trang chủ" href="/" />}
  </div>;
  return <DashboardShell>{children}</DashboardShell>;
}
