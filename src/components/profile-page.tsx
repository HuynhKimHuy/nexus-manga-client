"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  Check,
  CheckCheck,
  Monitor,
  Pencil,
  Save,
  Settings2,
  UserRound,
} from "lucide-react";
import { usePersonal, useToast } from "./providers";
import { AccountLayout } from "./account-layout";
import { Modal } from "./modal";
import { ReaderPreferences } from "./reader-preferences";
import "./reader.css";
import { AuthPanel } from "./auth-panel";
import { useAuth } from "./auth-provider";

export function ProfilePage() {
  const params = useSearchParams();
  const { user } = useAuth();
  const { personal, updatePersonal } = usePersonal();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(personal.profile.name);
  const [bio, setBio] = useState(personal.profile.bio);
  const settingsView = params.get("tab") === "settings";
  const registering = params.get("mode") === "register";
  const settings = personal.settings;
  const updateSettings = (values: Partial<typeof settings>) =>
    updatePersonal((current) => ({
      ...current,
      settings: { ...current.settings, ...values },
    }));

  return (
    <AccountLayout active={settingsView ? "settings" : "profile"}>
      <div className="page-heading account-heading">
        <div>
          <span className="eyebrow">KHÔNG GIAN CỦA BẠN</span>
          <h1>{settingsView ? "Cài đặt" : user ? "Tài khoản" : registering ? "Đăng ký" : "Đăng nhập"}</h1>
          <p>
            {settingsView
              ? "Một trải nghiệm đọc theo cách của riêng bạn."
              : user ? "Một chút về bạn và những hành trình đã qua." : registering ? "Bắt đầu hành trình khám phá những câu chuyện mới." : "Trở lại với những câu chuyện bạn yêu thích."}
          </p>
        </div>
        {settingsView ? (
          <Settings2 size={29} strokeWidth={1.3} />
        ) : (
          <UserRound size={29} strokeWidth={1.3} />
        )}
      </div>
      {!settingsView && <AuthPanel key={registering ? "register" : "login"} registering={registering} />}
      {!settingsView && user && (
        <>
          <section className="profile-overview">
            <div className="profile-avatar">
              <UserRound size={44} strokeWidth={1.25} />
            </div>
            <div className="profile-identity">
              <span className="eyebrow">HỒ SƠ TRÊN THIẾT BỊ</span>
              <h2>{personal.profile.name}</h2>
              <p>{personal.profile.bio}</p>
            </div>
            <button
              className="button secondary"
              onClick={() => {
                setName(personal.profile.name);
                setBio(personal.profile.bio);
                setEditing(true);
              }}
            >
              <Pencil size={15} />
              Chỉnh sửa
            </button>
          </section>
          <section className="profile-statistics">
            <h2>Hành trình đọc của bạn</h2>
            <div className="stats-grid">
              {[
                {
                  icon: Bookmark,
                  number: personal.following.filter(
                    (id) => !personal.completed.includes(id),
                  ).length,
                  label: "Đang theo dõi",
                  href: "/library",
                },
                {
                  icon: CheckCheck,
                  number: personal.completed.length,
                  label: "Đã đọc xong",
                  href: "/library?tab=completed",
                },
                {
                  icon: BookOpen,
                  number: personal.history.length,
                  label: "Truyện đã đọc",
                  href: "/library?tab=history",
                },
              ].map((stat) => (
                <Link
                  className="profile-stat"
                  href={stat.href}
                  key={stat.label}
                >
                  <stat.icon size={24} strokeWidth={1.5} />
                  <strong>{stat.number}</strong>
                  <span>{stat.label}</span>
                  <ArrowRight size={14} />
                </Link>
              ))}
            </div>
          </section>
        </>
      )}
      <section className="settings-section">
        <div className="section-heading">
          <h2>Tùy chọn đọc truyện</h2>
          <span className="autosaved">
            <Check size={12} />
            Tự động lưu
          </span>
        </div>
        <ReaderPreferences settings={settings} onChange={updateSettings} />
      </section>
      <section className="local-account-note">
        <Monitor size={22} strokeWidth={1.4} />
        <div>
          <h3>Hồ sơ trên thiết bị này</h3>
          <p>
            Thư viện, lịch sử và cài đặt của bạn được lưu trong trình duyệt hiện
            tại.
          </p>
        </div>
      </section>
      {editing && (
        <Modal title="Chỉnh sửa hồ sơ" onClose={() => setEditing(false)}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!name.trim()) return;
              updatePersonal((current) => ({
                ...current,
                profile: { name: name.trim(), bio: bio.trim() },
              }));
              setEditing(false);
              toast("Đã cập nhật hồ sơ của bạn.");
            }}
          >
            <label className="form-field">
              Tên hiển thị
              <input
                autoFocus
                required
                minLength={1}
                maxLength={40}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Tên của bạn"
              />
            </label>
            <label className="form-field">
              Giới thiệu
              <textarea
                maxLength={160}
                rows={3}
                value={bio}
                onChange={(event) => setBio(event.target.value)}
                placeholder="Đôi dòng về bạn..."
              />
              <span className="field-count">{bio.length}/160</span>
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => setEditing(false)}
              >
                Hủy
              </button>
              <button className="button primary" disabled={!name.trim()}>
                <Save size={16} />
                Lưu thay đổi
              </button>
            </div>
          </form>
        </Modal>
      )}
    </AccountLayout>
  );
}
