"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Bookmark,
  ChevronDown,
  Menu,
  Search,
  UserRound,
  X,
} from "lucide-react";
import { useApp } from "./providers";

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link
      href="/"
      className={`brand ${light ? "brand-light" : ""}`}
      aria-label="Nexus Manga - Trang chủ"
    >
      <span className="brand-mark">
        <BookOpen size={22} strokeWidth={1.8} />
      </span>
      <span>
        NEXUS<span className="brand-manga">MANGA</span>
      </span>
      <span className="brand-dot" />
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
  const { mangas } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const reader = pathname.startsWith("/read/");
  const genres = [...new Set(mangas.flatMap((manga) => manga.genres))];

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
    <>
      <a className="skip-link" href="#main-content">
        Đến nội dung
      </a>
      <header className="site-header">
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
            <Link
              className={`avatar-button ${pathname === "/profile" ? "selected" : ""}`}
              href="/profile"
              title="Tài khoản"
              aria-label="Tài khoản"
            >
              <UserRound size={18} />
            </Link>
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
        {mobileOpen && (
          <nav className="mobile-nav" aria-label="Điều hướng di động">
            {[
              ...links,
              { href: "/library", label: "Thư viện của tôi" },
              { href: "/profile", label: "Tài khoản" },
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
          </nav>
        )}
      </header>
      <main id="main-content" className="site-main">
        {children}
      </main>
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
        </div>
        <div className="container footer-bottom">
          <span>© Nexus Manga</span>
          <span>
            Nexus Manga
            <span className="footer-separator">/</span>Đọc. Khám phá. Kết nối.
          </span>
        </div>
      </footer>
    </>
  );
}
