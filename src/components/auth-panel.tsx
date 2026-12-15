"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Check, Eye, EyeOff, LayoutDashboard, LoaderCircle, LockKeyhole, LogOut, Mail, ShieldCheck, UserPlus } from "lucide-react";
import { register } from "@/lib/auth";
import { useAuth } from "./auth-provider";
import { useApp } from "./providers";

export function SignOutButton({ className = "button secondary" }: { className?: string }) {
  const { signOut } = useAuth();
  const { toast } = useApp();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  return <div className="sign-out-control">
    <button className={className} disabled={pending} onClick={async () => {
      setPending(true);
      setError("");
      try {
        const message = await signOut();
        if (message) setError(message);
        else toast("Bạn đã đăng xuất.");
      } catch {
        setError("Chưa thể đăng xuất. Vui lòng thử lại.");
      } finally { setPending(false); }
    }}>
      {pending ? <LoaderCircle size={16} className="auth-spinner" /> : <LogOut size={16} />}
      {pending ? "Đang đăng xuất…" : "Đăng xuất"}
    </button>
    {error && <p className="auth-error" role="alert">{error}</p>}
  </div>;
}

export function AuthPanel({ registering = false }: { registering?: boolean }) {
  const { user, loading, sessionError, retry, signIn } = useAuth();
  const { toast } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [confirmationVisible, setConfirmationVisible] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  if (loading) return <section className="auth-loading" role="status"><LoaderCircle className="auth-spinner" size={22} />Đang kiểm tra phiên đăng nhập…</section>;
  if (sessionError) return <section className="auth-session-error" role="alert"><p>{sessionError}</p><button className="button secondary" onClick={retry}>Thử lại</button></section>;
  if (user) return <section className="auth-account">
    <div className="auth-account-icon"><ShieldCheck size={25} /></div>
    <div className="auth-account-identity"><span className="auth-status"><Check size={13} />Đã đăng nhập</span><h2>{user.email}</h2><p>Chào mừng bạn trở lại với Nexus Manga.</p></div>
    <div className="auth-account-actions">
      {user.role?.toUpperCase() === "ADMIN" && <Link className="button primary" href="/dashboard"><LayoutDashboard size={18} />Vào Dashboard<ArrowRight size={16} /></Link>}
      <SignOutButton />
    </div>
  </section>;

  return <section className="auth-card" aria-labelledby="auth-heading">
    <div className="auth-intro">
      <span className="eyebrow">NEXUS MANGA / ĐỘC GIẢ</span>
      <div className="auth-illustration" aria-hidden="true"><BookOpen size={66} strokeWidth={1.2} /><span>もう一話</span></div>
      <h2>{registering ? <>Câu chuyện của bạn<br />bắt đầu từ đây.</> : <>Chương tiếp theo<br />đang chờ bạn.</>}</h2>
      <p>{registering ? <>Một tài khoản, vô vàn câu chuyện.<br />Tham gia thế giới manga cùng Nexus.</> : <>Mỗi lần trở lại, một câu chuyện mới.<br />Đăng nhập và tiếp tục khám phá cùng Nexus.</>}</p>
      <span className="auth-intro-footer"><span />Không gian nhỏ cho những đam mê lớn.</span>
    </div>
    <div className="auth-form-wrap">
      <span className="auth-form-icon">{registering ? <UserPlus size={23} strokeWidth={1.5} /> : <LockKeyhole size={23} strokeWidth={1.5} />}</span>
      <h2 id="auth-heading">{registered ? "Tài khoản đã sẵn sàng!" : registering ? "Tạo tài khoản Nexus" : "Chào mừng trở lại!"}</h2>
      <p>{registered ? "Đăng ký thành công. Đăng nhập để bắt đầu khám phá." : registering ? "Gia nhập cộng đồng yêu truyện ngay hôm nay." : "Đăng nhập vào tài khoản Nexus của bạn."}</p>
      {registered ? <div className="auth-success" role="status"><ShieldCheck size={32} /><p>Đã tạo tài khoản cho <strong>{email}</strong>.</p><Link className="button primary auth-submit" href="/profile">Đến trang đăng nhập<ArrowRight size={18} /></Link></div> : <>
      <nav className="auth-switch" aria-label="Tài khoản">
        <Link href="/profile" aria-current={!registering ? "page" : undefined} aria-disabled={pending} onClick={(event) => { if (pending) event.preventDefault(); }}>Đăng nhập</Link>
        <Link href="/profile?mode=register" aria-current={registering ? "page" : undefined} aria-disabled={pending} onClick={(event) => { if (pending) event.preventDefault(); }}>Đăng ký</Link>
      </nav>
      <form aria-busy={pending} onSubmit={async (event) => {
        event.preventDefault();
        if (pending) return;
        if (registering && password !== confirmation) {
          setError("Mật khẩu xác nhận chưa khớp. Vui lòng nhập lại.");
          return;
        }
        setPending(true);
        setError("");
        try {
          if (registering) {
            const result = await register(email, password);
            if (result.error) setError(result.error);
            else { setPassword(""); setConfirmation(""); setRegistered(true); }
            return;
          }
          const message = await signIn(email, password);
          if (message) setError(message);
          else { setPassword(""); toast("Đăng nhập thành công. Chào mừng bạn trở lại!"); }
        } catch {
          setError(registering ? "Không thể tạo tài khoản lúc này. Vui lòng thử lại." : "Không thể đăng nhập lúc này. Vui lòng thử lại.");
        } finally { setPending(false); }
      }}>
        <label className="form-field" htmlFor="login-email">Email
          <span className="auth-input"><Mail size={17} /><input id="login-email" name="email" type="email" autoComplete="username" placeholder="ban@example.com" required maxLength={255} value={email} onChange={(event) => setEmail(event.target.value)} disabled={pending} /></span>
        </label>
        <label className="form-field" htmlFor="login-password">Mật khẩu
          <span className="auth-input"><LockKeyhole size={17} /><input id="login-password" name="password" type={visible ? "text" : "password"} autoComplete={registering ? "new-password" : "current-password"} placeholder={registering ? "Tạo mật khẩu từ 8 ký tự" : "Nhập mật khẩu của bạn"} required minLength={registering ? 8 : undefined} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} disabled={pending} aria-describedby={[registering && "password-hint", error && "login-error"].filter(Boolean).join(" ") || undefined} /><button type="button" className="icon-button" aria-label={visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={17} /> : <Eye size={17} />}</button></span>
          {registering && <span className="auth-field-hint" id="password-hint">Sử dụng từ 8 đến 128 ký tự.</span>}
        </label>
        {registering && <label className="form-field" htmlFor="register-confirmation">Xác nhận mật khẩu
          <span className="auth-input"><LockKeyhole size={17} /><input id="register-confirmation" name="passwordConfirmation" type={confirmationVisible ? "text" : "password"} autoComplete="new-password" placeholder="Nhập lại mật khẩu của bạn" required minLength={8} maxLength={128} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} disabled={pending} aria-invalid={error && password !== confirmation ? true : undefined} aria-describedby={error ? "login-error" : undefined} /><button type="button" className="icon-button" aria-label={confirmationVisible ? "Ẩn mật khẩu xác nhận" : "Hiện mật khẩu xác nhận"} aria-pressed={confirmationVisible} onClick={() => setConfirmationVisible(!confirmationVisible)}>{confirmationVisible ? <EyeOff size={17} /> : <Eye size={17} />}</button></span>
        </label>}
        {error && <p id="login-error" className="auth-error" role="alert">{error}</p>}
        <button className="button primary auth-submit" disabled={pending}>{pending ? <><LoaderCircle size={18} className="auth-spinner" />{registering ? "Đang tạo tài khoản…" : "Đang đăng nhập…"}</> : <>{registering ? "Tạo tài khoản" : "Đăng nhập"}<ArrowRight size={18} /></>}</button>
      </form>
      <p className="auth-alternate">{registering ? "Đã có tài khoản?" : "Chưa có tài khoản?"} <Link href={registering ? "/profile" : "/profile?mode=register"} aria-disabled={pending} onClick={(event) => { if (pending) event.preventDefault(); }}>{registering ? "Đăng nhập ngay" : "Đăng ký ngay"}</Link></p>
      </>}
      <p className="auth-privacy"><ShieldCheck size={14} />Phiên đăng nhập được bảo vệ an toàn.</p>
    </div>
  </section>;
}
