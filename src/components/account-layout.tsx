"use client";

import Link from "next/link";
import {
  BookOpen,
  ChevronRight,
  Clock3,
  Settings2,
  UserRound,
} from "lucide-react";

const accountLinks = [
  { href: "/library", label: "Thư viện", icon: BookOpen, active: "library" },
  {
    href: "/library?tab=history",
    label: "Lịch sử đọc",
    icon: Clock3,
    active: "history",
  },
  { href: "/profile", label: "Tài khoản", icon: UserRound, active: "profile" },
  {
    href: "/profile?tab=settings",
    label: "Cài đặt",
    icon: Settings2,
    active: "settings",
  },
];

export function AccountLayout({
  active,
  children,
}: {
  active: string;
  children: React.ReactNode;
}) {
  return (
    <div className="container inner-page account-page">
      <div className="breadcrumb">
        <Link href="/">Trang chủ</Link>
        <ChevronRight size={12} />
        <span>Không gian của bạn</span>
      </div>
      <div className="account-layout">
        <aside className="account-nav" aria-label="Không gian cá nhân">
          <span className="eyebrow">CỦA RIÊNG BẠN</span>
          <nav>
            {accountLinks.map((link) => (
              <Link
                href={link.href}
                key={link.active}
                className={active === link.active ? "active" : ""}
                aria-current={active === link.active ? "page" : undefined}
              >
                <link.icon size={18} />
                {link.label}
                {active === link.active && <ChevronRight size={14} />}
              </Link>
            ))}
          </nav>
          <div className="account-note">
            <BookOpen size={23} strokeWidth={1.3} />
            <p>
              Luôn có một câu chuyện
              <br />
              đang chờ bạn.
            </p>
          </div>
        </aside>
        <div className="account-content">{children}</div>
      </div>
    </div>
  );
}
