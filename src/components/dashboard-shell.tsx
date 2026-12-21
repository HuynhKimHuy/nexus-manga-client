"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, Compass, History, House, LayoutDashboard, LibraryBig, Menu, Settings, Tags, Users } from "lucide-react";
import { useAuth } from "./auth-provider";
import { ThemeToggle } from "./theme-toggle";
import { Modal } from "./modal";
import styles from "./dashboard-shell.module.css";

const sections = [
  { href: "/dashboard", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/dashboard/manage", label: "Quản lý truyện", icon: BookOpen },
  { href: "/dashboard/manage?tab=genre", label: "Thể loại", icon: Tags },
  { href: "/dashboard/users", label: "Người dùng", icon: Users },
];
const readerLinks = [
  { href: "/", label: "Trang chủ", icon: House },
  { href: "/browse", label: "Khám phá", icon: Compass },
  { href: "/library", label: "Thư viện", icon: LibraryBig },
  { href: "/library?tab=history", label: "Lịch sử đọc", icon: History },
];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const genreTab = useSearchParams().get("tab") === "genre";
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const activeHref = pathname.startsWith("/dashboard/manage") ? (genreTab ? "/dashboard/manage?tab=genre" : "/dashboard/manage") : pathname;
  const current = sections.find((section) => section.href === activeHref) ?? sections[0];

  return <div className={styles.shell} data-collapsed={collapsed}>
    <aside className={styles.sidebar} aria-label="Thanh quản lý">
      <DashboardNavigation onNavigate={() => setMenuOpen(false)} collapsed={collapsed} onToggle={() => setCollapsed((value) => !value)} />
    </aside>
    {menuOpen && <Modal title="Truyện Mất Ngủ" className={styles.drawer} onClose={() => setMenuOpen(false)}><DashboardNavigation onNavigate={() => setMenuOpen(false)} /></Modal>}
    <div className={styles.workspace}>
      <header className={styles.topbar}>
        <div className={styles.location}><button className={`icon-button ${styles.menuToggle}`} aria-label="Mở thanh quản lý" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={21} /></button><span className={styles.desktopLabel}>Quản trị</span><ChevronRight className={styles.desktopLabel} size={13} /><strong>{current.label}</strong></div>
        <div className={styles.topActions}><ThemeToggle /><Link href="/" className={styles.backLink}>Về trang đọc truyện<ChevronRight size={14} /></Link></div>
      </header>
      <div className={styles.content}>{children}</div>
    </div>
  </div>;
}

function DashboardNavigation({ onNavigate, collapsed = false, onToggle }: { onNavigate: () => void; collapsed?: boolean; onToggle?: () => void }) {
  const pathname = usePathname();
  const genreTab = useSearchParams().get("tab") === "genre";
  const { user } = useAuth();
  const activeHref = pathname.startsWith("/dashboard/manage") ? (genreTab ? "/dashboard/manage?tab=genre" : "/dashboard/manage") : pathname;
  return <div className={styles.railContent}>
    <div className={styles.brandRow}>
      <Link href="/dashboard" className={styles.wordmark} onClick={onNavigate} aria-label="Truyện Mất Ngủ - Tổng quan"><Image src="/logo.svg" alt="Truyện Mất Ngủ" width={2172} height={724} className={styles.brandLogo} unoptimized /><span className={styles.brandLabel}>QUẢN TRỊ</span></Link>
      {onToggle && <button type="button" className={styles.collapse} aria-label={collapsed ? "Mở rộng thanh quản lý" : "Thu gọn thanh quản lý"} aria-expanded={!collapsed} onClick={onToggle}>{collapsed ? <ChevronRight size={19} /> : <ChevronLeft size={19} />}</button>}
    </div>
    <nav className={styles.navigation} aria-label="Quản trị">
      {sections.map(({ href, label, icon: Icon }) => <Link key={href} href={href} aria-label={label} title={collapsed ? label : undefined} aria-current={activeHref === href ? "page" : undefined} onClick={onNavigate}><Icon size={21} strokeWidth={1.7} /><span>{label}</span></Link>)}
    </nav>
    <div className={styles.readerSection}><span className={styles.groupLabel}>KHÁM PHÁ</span><nav className={styles.navigation} aria-label="Điều hướng truyện">{readerLinks.map(({ href, label, icon: Icon }) => <Link key={href} href={href} aria-label={label} title={collapsed ? label : undefined} onClick={onNavigate}><Icon size={20} strokeWidth={1.7} /><span>{label}</span></Link>)}</nav></div>
    <div className={styles.railFooter}>
      <Link href="/profile" className={styles.operator} onClick={onNavigate} aria-label="Tài khoản của tôi" title={collapsed ? user?.email : undefined}><span className={styles.avatar}>{user?.email.charAt(0).toUpperCase()}</span><span className={styles.identity}><strong>Tài khoản</strong><small>{user?.email}</small></span><ChevronRight size={17} /></Link>
      <div className={styles.settings}><Link href="/profile?tab=settings" onClick={onNavigate} aria-label="Cài đặt" title={collapsed ? "Cài đặt" : undefined}><Settings size={21} strokeWidth={1.7} /><span>Cài đặt</span></Link></div>
    </div>
  </div>;
}
