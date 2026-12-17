"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  ArrowUpRight,
  Bookmark,
  ChevronDown,
  LoaderCircle,
  LayoutDashboard,
  LogIn,
  Menu,
  Search,
  UserRound,
  X,
} from "lucide-react";
import { useCatalog } from "./providers";
import { ChristmasGreeting, HomeSnow } from "./christmas";
import holiday from "./christmas.module.css";
import anime from "./anime.module.css";
import { ThemeToggle } from "./theme-toggle";
import { useAuth } from "./auth-provider";
import { SignOutButton } from "./auth-panel";
import { FooterContact, WelcomeNotice } from "./welcome-notice";

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link
      href="/"
      className={`brand ${light ? "brand-light" : ""}`}
      aria-label="Nexus Manga - Trang chủ"
    >
      <Image src="/logo.svg" alt="Nexus Manga" width={420} height={110} className={`${holiday.logo} ${holiday.logoLight}`} unoptimized />
      <Image src="/logo-dark.svg" alt="Nexus Manga" width={420} height={110} className={`${holiday.logo} ${holiday.logoDark}`} unoptimized />
    </Link>
  );
}

const links = [
  { href: "/", label: "Trang chủ" },
  { href: "/browse", label: "Khám phá" },
  { href: "/rankings", label: "Bảng xếp hạng" },
];

export function SiteShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { mangas } = useCatalog();
  const { user, loading: authLoading, sessionError } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const reader = pathname.startsWith("/read/");
  const genres = useMemo(() => [...new Set(mangas.flatMap((manga) => manga.genres))], [mangas]);

  if (pathname.startsWith("/dashboard")) return (
    <MotionConfig reducedMotion="user">
      <div className={`${holiday.shell} ${anime.theme}`}>
        <a className="skip-link" href="#main-content">Đến nội dung</a>
        <main id="main-content">{children}</main>
      </div>
    </MotionConfig>
  );

  if (reader)
    return (
      <>
        <a className="skip-link" href="#main-content">
          Đến nội dung
        </a>
        {children}
      </>
    );

  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 300, damping: 28 }}>
    <div className={`${holiday.shell} ${anime.theme}`}>
      <WelcomeNotice />
      <a className="skip-link" href="#main-content">
        Đến nội dung
      </a>
      <header className="site-header">
        <ChristmasGreeting />
        <div className="container header-inner">
          <Brand />
          <nav className="desktop-nav" aria-label="Điều hướng chính">
            {links.slice(0, 2).map((link) => (
              <Link
                className={pathname === link.href ? "active" : ""}
                aria-current={pathname === link.href ? "page" : undefined}
                key={link.href}
                href={link.href}
              >
                {link.label}
              </Link>
            ))}
            {genres.length > 0 && (
              <details className="genre-menu">
                <summary>
                  Thể loại
                  <ChevronDown size={12} />
                </summary>
                <div className="genre-dropdown">
                  {genres.map((genre) => (
                    <Link
                      key={genre}
                      href={`/browse?genre=${encodeURIComponent(genre)}`}
                      onClick={(event) =>
                        event.currentTarget
                          .closest("details")
                          ?.removeAttribute("open")
                      }
                    >
                      {genre}
                    </Link>
                  ))}
                </div>
              </details>
            )}
            <Link
              className={pathname === "/rankings" ? "active" : ""}
              href="/rankings"
            >
              Bảng xếp hạng
            </Link>
          </nav>
          <div className="header-actions">
            {user?.role?.toUpperCase() === "ADMIN" && <Link className="button secondary admin-dashboard-link" href="/dashboard" title="Vào Dashboard" aria-label="Vào Dashboard" aria-current={pathname.startsWith("/dashboard") ? "page" : undefined}><LayoutDashboard size={18} /><span>Dashboard</span></Link>}
            <ThemeToggle />
            <form
              className="header-search"
              role="search"
              onSubmit={(event) => {
                event.preventDefault();
                router.push(
                  `/browse${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ""}`,
                );
                setMobileOpen(false);
              }}
            >
              <Search size={16} />
              <input
                aria-label="Tìm truyện, tác giả"
                placeholder="Tìm truyện, tác giả..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <kbd>↵</kbd>
            </form>
            <Link
              className="icon-button mobile-search"
              href="/browse"
              title="Tìm kiếm"
              aria-label="Tìm kiếm"
            >
              <Search size={19} />
            </Link>
            <Link
              className={`icon-button library-link ${pathname === "/library" ? "selected" : ""}`}
              href="/library"
              title="Thư viện"
              aria-label="Thư viện"
            >
              <Bookmark size={19} />
            </Link>
            <span className="header-divider" />
            {authLoading ? <span className="avatar-button" role="status" aria-label="Đang kiểm tra tài khoản"><LoaderCircle size={18} className="auth-spinner" /></span> : user ? <details className="account-menu" onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.currentTarget.removeAttribute("open");
                event.currentTarget.querySelector("summary")?.focus();
              }
            }}>
              <summary className="avatar-button" aria-label="Mở menu tài khoản" title={user.email}>
                {user.email.charAt(0).toUpperCase()}
              </summary>
              <div className="account-dropdown">
                <span className="eyebrow">TÀI KHOẢN NEXUS</span>
                <strong>{user.email}</strong>
                {user.role?.toUpperCase() === "ADMIN" && <Link href="/dashboard" onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}><LayoutDashboard size={16} />Vào Dashboard</Link>}
                <Link href="/profile" onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}><UserRound size={16} />Tài khoản của tôi</Link>
                <Link href="/library" onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}><Bookmark size={16} />Thư viện của tôi</Link>
                <SignOutButton />
              </div>
            </details> : <Link
              className={`button secondary auth-login-link ${pathname === "/profile" ? "selected" : ""}`}
              href="/profile"
              title={authLoading ? "Đang kiểm tra tài khoản" : sessionError ? "Kiểm tra tài khoản" : "Đăng nhập"}
              aria-label={authLoading ? "Đang kiểm tra tài khoản" : sessionError ? "Kiểm tra tài khoản" : "Đăng nhập"}
            >
              <LogIn size={17} /><span>Đăng nhập</span>
            </Link>}
            <button
              className="icon-button mobile-menu-button"
              onClick={() => setMobileOpen(!mobileOpen)}
              title={mobileOpen ? "Đóng menu" : "Mở menu"}
              aria-label={mobileOpen ? "Đóng menu" : "Mở menu"}
              aria-expanded={mobileOpen}
            >
              {mobileOpen ? <X size={21} /> : <Menu size={21} />}
            </button>
          </div>
        </div>
        <AnimatePresence initial={false}>
        {mobileOpen && (
          <motion.nav
            className="mobile-nav"
            aria-label="Điều hướng di động"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            style={{ overflow: "hidden" }}
          >
            {[
              ...links,
              ...(user?.role?.toUpperCase() === "ADMIN" ? [{ href: "/dashboard", label: "Dashboard" }] : []),
              { href: "/library", label: "Thư viện của tôi" },
              { href: "/profile", label: user ? "Tài khoản" : "Đăng nhập" },
            ].map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={pathname === link.href ? "active" : ""}
                onClick={() => setMobileOpen(false)}
              >
                {link.label}
                <ArrowUpRight size={15} />
              </Link>
            ))}
          </motion.nav>
        )}
        </AnimatePresence>
      </header>
      {pathname === "/" && <HomeSnow />}
      <motion.main
        key={pathname}
        id="main-content"
        className="site-main"
        initial={false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: "easeOut" }}
      >
        {children}
      </motion.main>
      <footer className="site-footer">
        <div className="container footer-main">
          <div>
            <Brand />
            <p>Những câu chuyện hay, luôn ở đây.</p>
          </div>
          <nav aria-label="Liên kết cuối trang">
            <Link href="/browse">Khám phá</Link>
            <Link href="/library">Thư viện</Link>
            <Link href="/profile">Tài khoản</Link>
          </nav>
          <FooterContact />
        </div>
        <div className="container footer-bottom">
          <span>© Nexus Manga</span>
          <span>
            Nexus Manga
            <span className="footer-separator">/</span>Đọc. Khám phá. Kết nối.
          </span>
        </div>
      </footer>
    </div>
    </MotionConfig>
  );
}
