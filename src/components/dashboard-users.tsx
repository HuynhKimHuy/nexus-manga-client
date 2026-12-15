"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Check, ChevronLeft, ChevronRight, CircleAlert, Copy, Mail, RefreshCw, Search, ShieldCheck, UserRound, Users, X } from "lucide-react";
import { loadAdminUser, loadAdminUsers } from "@/lib/admin";
import type { AdminUserDetail, AdminUserDirectory } from "@/lib/admin-types";
import { useAuth } from "./auth-provider";
import styles from "./dashboard-users.module.css";

const roleName = (role: string) => role.toUpperCase() === "ADMIN" ? "Quản trị viên" : role.toUpperCase() === "USER" ? "Độc giả" : role;
function date(value?: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "Chưa có dữ liệu";
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value));
}
function statusName(value?: string) {
  return value === "ACTIVE" ? "Đang hoạt động" : value === "BANNED" ? "Đã khóa" : "Chưa có dữ liệu";
}
function Avatar({ src, name }: { src?: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  return <span className={styles.avatar}>{src && !failed ? <Image src={src} alt={`Ảnh đại diện ${name}`} width={80} height={80} unoptimized onError={() => setFailed(true)} /> : name.charAt(0).toUpperCase()}</span>;
}

export function DashboardUsers() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState({ search: "", page: 1 });
  const [directory, setDirectory] = useState<AdminUserDirectory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadAdminUsers(filter.page, filter.search).then((result) => {
      if (cancelled) return;
      if (result.error) setError(result.error);
      else if (result.data) setDirectory(result.data);
    }).catch(() => { if (!cancelled) setError("Chưa thể tải danh sách tài khoản. Vui lòng thử lại."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [filter, attempt]);

  function reload() { setError(""); setLoading(true); setAttempt((value) => value + 1); }
  function changePage(page: number) { setError(""); setLoading(true); setFilter((value) => ({ ...value, page })); }
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setLoading(true); setSelectedId(null);
    setFilter({ search: query.trim(), page: 1 });
  }

  return <div className={styles.page}>
    <header className={styles.heading}>
      <div><span className={styles.eyebrow}>THÀNH VIÊN NEXUS</span><h1>Quản lý tài khoản</h1><p>Danh sách các tài khoản đã đăng ký, sắp xếp mới nhất trước.</p></div>
      <button className={styles.secondaryButton} type="button" onClick={reload} disabled={loading}><RefreshCw size={17} />Làm mới danh sách</button>
    </header>
    <section className={styles.directory} aria-labelledby="directory-title" aria-busy={loading}>
      <div className={styles.sectionHeading}><span className={styles.sectionIcon}><Users size={21} /></span><div><h2 id="directory-title">Tài khoản đã đăng ký</h2><p>{!loading && !error && directory ? `${directory.meta.total} tài khoản${filter.search ? " phù hợp tìm kiếm" : " đã đăng ký"}` : "Theo dõi thời gian đăng ký, email, vai trò và trạng thái."}</p></div></div>
      <form onSubmit={search} className={styles.searchForm}>
        <label htmlFor="user-search" className={styles.fieldLabel}>Tìm theo email hoặc mã tài khoản</label>
        <div className={styles.searchControls}><div className={styles.search}><Search size={19} /><input id="user-search" placeholder="Nhập email hoặc UUID…" value={query} maxLength={255} onChange={(event) => setQuery(event.target.value)} autoCapitalize="none" autoComplete="off" spellCheck={false} /></div><button className={styles.primaryButton} disabled={loading}><Search size={17} />Tìm kiếm</button></div>
      </form>
      {error && <div className={styles.error} role="alert"><CircleAlert size={24} /><div><h3>Chưa thể tải danh sách tài khoản</h3><p>{error}</p></div><button className={styles.secondaryButton} onClick={reload}>Thử lại</button></div>}
      {loading && <div className={styles.loading} role="status"><RefreshCw size={22} className="auth-spinner" /><strong>Đang tải tài khoản đã đăng ký…</strong></div>}
      {!loading && !error && directory && <>
        {directory.users.length ? <div className={styles.tableScroll}><table className={styles.table}>
          <caption className="sr-only">Danh sách tài khoản đã đăng ký, mới nhất trước</caption>
          <thead><tr><th scope="col">Email / Mã tài khoản</th><th scope="col">Vai trò</th><th scope="col">Trạng thái</th><th scope="col">Đăng ký lúc</th><th scope="col">Chi tiết</th></tr></thead>
          <tbody>{directory.users.map((account) => <tr key={account.id}>
            <td><strong>{account.email}</strong><code>{account.id}</code></td>
            <td>{roleName(account.role)}</td><td>{statusName(account.status)}</td><td>{date(account.createdAt)}</td>
            <td><button className={styles.refreshButton} aria-label={`Xem tài khoản ${account.email}`} onClick={() => setSelectedId(account.id)}>Xem<ArrowRight size={15} /></button></td>
          </tr>)}</tbody>
        </table></div> : <div className={styles.loading}><Users size={28} /><strong>{filter.search ? "Không tìm thấy tài khoản phù hợp" : "Chưa có tài khoản trên trang này"}</strong><p>{filter.search ? "Thử tìm bằng email hoặc mã tài khoản khác." : "Tài khoản mới sẽ xuất hiện sau khi đăng ký. Bạn có thể làm mới danh sách hoặc quay lại trang trước."}</p></div>}
        <nav className={styles.pagination} aria-label="Phân trang tài khoản"><span>Trang {directory.meta.page} / {Math.max(1, directory.meta.totalPages)} · {directory.meta.total} tài khoản</span><div><button className={styles.secondaryButton} disabled={directory.meta.page <= 1} onClick={() => changePage(directory.meta.page - 1)}><ChevronLeft size={16} />Trước</button><button className={styles.secondaryButton} disabled={directory.meta.page >= directory.meta.totalPages} onClick={() => changePage(directory.meta.page + 1)}>Sau<ChevronRight size={16} /></button></div></nav>
      </>}
    </section>
    {selectedId && <AccountDetail key={selectedId} userId={selectedId} onClose={() => setSelectedId(null)} />}
  </div>;
}

function AccountDetail({ userId, onClose }: { userId: string; onClose: () => void }) {
  const { user } = useAuth();
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [copyMessage, setCopyMessage] = useState("");
  useEffect(() => {
    let cancelled = false;
    loadAdminUser(userId).then((result) => {
      if (cancelled) return;
      if (result.error) setError(result.error);
      else if (result.data) setDetail(result.data);
    }).catch(() => { if (!cancelled) setError("Chưa thể tải tài khoản. Vui lòng thử lại."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId, attempt]);
  function retry() { setError(""); setLoading(true); setAttempt((value) => value + 1); }
  async function copyId() {
    if (!account) return;
    try { await navigator.clipboard.writeText(account.id); setCopyMessage("Đã sao chép mã người dùng."); }
    catch { setCopyMessage("Chưa thể sao chép. Bạn có thể chọn và sao chép mã bên trên."); }
  }
  const account = !loading && !error ? detail?.account : null;
  const profile = detail?.profile;
  const name = profile?.displayName || account?.email.split("@")[0] || "Người dùng";
  const isSelf = account?.id.toLowerCase() === user?.id.toLowerCase();
  const knownVerification = account && "emailVerifiedAt" in account;
  const statusStyle = account?.status === "ACTIVE" ? styles.active : account?.status === "BANNED" ? styles.banned : "";

  return <section aria-label="Chi tiết tài khoản" aria-busy={loading}>
    <div className={styles.resultHeading}><h2><UserRound size={18} />Chi tiết tài khoản</h2><button className={styles.refreshButton} onClick={onClose}><X size={16} />Đóng chi tiết</button></div>
    <div>
      {error && <div className={styles.error} role="alert"><CircleAlert size={24} /><div><h3>Chưa thể hiển thị tài khoản</h3><p>{error}</p></div><button className={styles.secondaryButton} onClick={retry}>Thử lại</button></div>}
      {loading && <div className={styles.loading} role="status"><RefreshCw size={22} className="auth-spinner" /><strong>Đang tải chi tiết tài khoản…</strong></div>}
      {account && <div className={styles.detailGrid}>
        <section className={styles.profile} aria-labelledby="profile-title">
          <div className={styles.profileCover} aria-hidden="true"><Users size={90} strokeWidth={.7} /></div>
          <div className={styles.profileBody}>
            <div className={styles.avatarRow}><Avatar key={profile?.avatarUrl || account.id} src={profile?.avatarUrl} name={name} />{isSelf && <span className={styles.self}>Tài khoản của bạn</span>}</div>
            <h2 id="profile-title">{name}</h2><p className={styles.email}>{account.email}</p>
            <span className={styles.role}><ShieldCheck size={14} />{roleName(account.role)}</span>
            <div className={styles.bio}><h3>Giới thiệu</h3><p>{profile?.bio || (detail?.profileUnavailable ? "Chưa tải được hồ sơ mở rộng của tài khoản này." : "Người dùng chưa thêm lời giới thiệu.")}</p></div>
            {isSelf && <Link href="/profile" className={styles.profileLink}>Mở trang cá nhân<ArrowRight size={16} /></Link>}
          </div>
        </section>

        <div className={styles.accountDetails}>
          <div className={styles.overview}>
            <div className={`${styles.stat} ${statusStyle}`}><span className={styles.statLabel}><span className={styles.statusDot} />Trạng thái</span><strong>{statusName(account.status)}</strong></div>
            <div className={styles.stat}><span className={styles.statLabel}><Mail size={15} />Email</span><strong>{knownVerification ? account.emailVerifiedAt ? <><Check size={15} />Đã xác minh</> : "Chưa xác minh" : "Chưa có dữ liệu"}</strong></div>
          </div>
          <section className={styles.facts} aria-labelledby="account-title">
            <div className={styles.factsHeading}><span className={styles.sectionIcon}><UserRound size={20} /></span><div><h2 id="account-title">Thông tin tài khoản</h2><p>Thông tin định danh và lịch sử cập nhật.</p></div></div>
            <dl>
              <div className={styles.idRow}><dt>Mã người dùng</dt><dd><code>{account.id}</code><button className={styles.copyButton} onClick={copyId} aria-label="Sao chép mã người dùng" title="Sao chép mã người dùng">{copyMessage.startsWith("Đã") ? <Check size={16} /> : <Copy size={16} />}</button></dd></div>
              <div><dt>Địa chỉ email</dt><dd>{account.email}</dd></div>
              <div><dt>Vai trò</dt><dd>{roleName(account.role)}</dd></div>
              <div><dt>Ngày tham gia</dt><dd>{date(account.createdAt)}</dd></div>
              <div><dt>Xác minh email</dt><dd>{knownVerification ? account.emailVerifiedAt ? date(account.emailVerifiedAt) : "Chưa xác minh" : "Chưa có dữ liệu"}</dd></div>
              <div><dt>Cập nhật gần nhất</dt><dd>{date(account.updatedAt)}</dd></div>
            </dl>
            <p className={styles.copyFeedback} role="status">{copyMessage}</p>
          </section>
        </div>
      </div>}
    </div>
  </section>;
}
