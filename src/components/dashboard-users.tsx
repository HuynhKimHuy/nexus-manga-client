"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Check, CircleAlert, Copy, Fingerprint, Info, LockKeyhole, Mail, RefreshCw, Search, ShieldCheck, UserRound, Users } from "lucide-react";
import { loadAdminUser } from "@/lib/admin";
import type { AdminUserDetail } from "@/lib/admin-types";
import { useAuth } from "./auth-provider";
import styles from "./dashboard-users.module.css";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const roleName = (role: string) => role.toUpperCase() === "ADMIN" ? "Quản trị viên" : role.toUpperCase() === "USER" ? "Độc giả" : role;
function date(value?: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "Chưa có dữ liệu";
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value));
}

function Avatar({ src, name }: { src?: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  return <span className={styles.avatar}>{src && !failed ? <Image src={src} alt={`Ảnh đại diện ${name}`} width={80} height={80} unoptimized onError={() => setFailed(true)} /> : name.charAt(0).toUpperCase()}</span>;
}

export function DashboardUsers() {
  const { user } = useAuth();
  const [query, setQuery] = useState("");
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [validation, setValidation] = useState("");
  const [selectedId, setSelectedId] = useState(user?.id ?? "");
  const [attempt, setAttempt] = useState(0);
  const [copyMessage, setCopyMessage] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const targetId = selectedId || user?.id;

  useEffect(() => {
    if (!targetId) return;
    let cancelled = false;
    loadAdminUser(targetId).then((result) => {
      if (cancelled) return;
      if (result.error) setError(result.error);
      else if (result.data) { setDetail(result.data); setError(""); }
    }).catch(() => { if (!cancelled) setError("Chưa thể tải tài khoản. Vui lòng thử lại."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [targetId, attempt]);

  function loadAccount(id: string) {
    setValidation(""); setError(""); setCopyMessage(""); setLoading(true); setDetail(null);
    setSelectedId(id); setAttempt((value) => value + 1);
  }
  function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = query.trim();
    if (!uuid.test(target)) { setValidation("Mã người dùng chưa hợp lệ. Hãy nhập đầy đủ UUID gồm 36 ký tự."); input.current?.focus(); return; }
    loadAccount(target);
  }
  function showCurrent() {
    if (!user) return;
    setQuery(""); loadAccount(user.id);
  }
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
  const statusName = account?.status === "ACTIVE" ? "Đang hoạt động" : account?.status === "BANNED" ? "Đã khóa" : "Chưa có dữ liệu";
  const statusStyle = account?.status === "ACTIVE" ? styles.active : account?.status === "BANNED" ? styles.banned : "";

  return <div className={styles.page}>
    <header className={styles.heading}>
      <div><span className={styles.eyebrow}>THÀNH VIÊN NEXUS</span><h1>Quản lý người dùng</h1><p>Tra cứu hồ sơ và nắm nhanh thông tin tài khoản.</p></div>
      <button className={styles.secondaryButton} type="button" onClick={showCurrent} disabled={loading || !user}><UserRound size={17} />Tài khoản của tôi</button>
    </header>

    <section className={styles.directory} aria-labelledby="directory-title">
      <div className={styles.sectionHeading}><span className={styles.sectionIcon}><Search size={21} /></span><div><h2 id="directory-title">Tra cứu người dùng</h2><p>Nhập mã người dùng để xem thông tin chi tiết.</p></div><span className={styles.readBadge}><LockKeyhole size={13} />Chỉ xem</span></div>
      <form onSubmit={lookup} className={styles.searchForm}>
        <label htmlFor="user-search" className={styles.fieldLabel}>Mã người dùng <span>UUID</span></label>
        <div className={styles.searchControls}><div className={styles.search} data-invalid={!!validation}><Fingerprint size={19} /><input id="user-search" ref={input} aria-invalid={!!validation} aria-describedby={validation ? "user-search-error" : "user-search-help"} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" value={query} onChange={(event) => { setQuery(event.target.value); setValidation(""); }} disabled={loading} autoCapitalize="none" autoComplete="off" spellCheck={false} /></div><button className={styles.primaryButton} disabled={loading || !query.trim()}>{loading ? <RefreshCw size={16} className="auth-spinner" /> : <Search size={17} />}{loading ? "Đang tải…" : "Tra cứu"}</button></div>
        {validation ? <p className={styles.validation} id="user-search-error" role="alert"><CircleAlert size={14} />{validation}</p> : <p className={styles.help} id="user-search-help">Dùng mã UUID gồm 36 ký tự, bao gồm cả dấu gạch nối.</p>}
      </form>
      <div className={styles.scope}><Info size={15} /><p>Hiện hỗ trợ tra cứu từng tài khoản. Danh sách thành viên và thao tác phân quyền sẽ được bổ sung sau.</p></div>
    </section>

    <div className={styles.resultHeading}><h2><Users size={18} />{isSelf ? "Hồ sơ của bạn" : "Kết quả tra cứu"}</h2>{account && <button className={styles.refreshButton} onClick={() => loadAccount(account.id)}><RefreshCw size={14} />Làm mới</button>}</div>
    <div aria-busy={loading}>
      {error && <div className={styles.error} role="alert"><span className={styles.errorIcon}><CircleAlert size={24} /></span><div><h3>Chưa thể hiển thị tài khoản</h3><p>{error}</p></div><button className={styles.secondaryButton} onClick={() => targetId && loadAccount(targetId)}><RefreshCw size={15} />Thử lại</button></div>}
      {loading && <div className={styles.loading} role="status"><RefreshCw size={22} className="auth-spinner" /><strong>Đang tải thông tin người dùng</strong><p>Hồ sơ và trạng thái tài khoản sẽ hiển thị tại đây.</p><div className={styles.skeleton} aria-hidden="true"><span /><span /><span /></div></div>}
      {!loading && !account && !error && <div className={styles.loading}><Users size={28} /><strong>Tra cứu một người dùng</strong><p>Nhập mã UUID ở trên hoặc mở tài khoản của bạn để bắt đầu.</p></div>}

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
            <div className={`${styles.stat} ${statusStyle}`}><span className={styles.statLabel}><span className={styles.statusDot} />Trạng thái</span><strong>{statusName}</strong></div>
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
  </div>;
}
