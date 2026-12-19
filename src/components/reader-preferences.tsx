"use client";

import type { ReaderSettings } from "@/lib/types";

export function ReaderPreferences({
  settings,
  onChange,
}: {
  settings: ReaderSettings;
  onChange: (settings: Partial<ReaderSettings>) => void;
}) {
  const fit = settings.mode === "scroll" && settings.fit === "screen" ? "width" : settings.fit;
  return (
    <div className="mr-preferences">
      <label>
        <span>Chế độ đọc</span>
        <select
          value={settings.mode}
          onChange={(e) =>
            onChange({ mode: e.target.value as ReaderSettings["mode"] })
          }
        >
          <option value="book">Sách lật trang</option>
          <option value="scroll">Cuộn dọc</option>
        </select>
      </label>
      <label>
        <span>Hướng đọc</span>
        <select
          value={settings.direction}
          onChange={(e) =>
            onChange({
              direction: e.target.value as ReaderSettings["direction"],
            })
          }
        >
          <option value="rtl">Phải → trái (RTL)</option>
          <option value="ltr">Trái → phải (LTR)</option>
        </select>
      </label>
      <label>
        <span>Hiển thị</span>
        <select
          disabled={settings.mode !== "book"}
          value={settings.display}
          onChange={(e) =>
            onChange({ display: e.target.value as ReaderSettings["display"] })
          }
        >
          <option value="single">Một trang</option>
          <option value="double">Hai trang khi đủ rộng</option>
        </select>
      </label>
      <label>
        <span>Kích thước ảnh</span>
        <select
          value={fit}
          onChange={(e) =>
            onChange({ fit: e.target.value as ReaderSettings["fit"] })
          }
        >
          {settings.mode === "book" && <option value="screen">Vừa chiều cao</option>}
          <option value="width">Vừa chiều rộng</option>
          <option value="custom">Chiều rộng tùy chỉnh</option>
        </select>
      </label>
      {settings.fit === "custom" && (
        <label>
          <span>Chiều rộng: {settings.width} px</span>
          <input
            type="range"
            min={480}
            max={1080}
            step={20}
            value={settings.width}
            onChange={(e) => onChange({ width: Number(e.target.value) })}
          />
        </label>
      )}
      <label>
        <span>Hiệu ứng lật trang</span>
        <select
          disabled={settings.mode !== "book"}
          value={String(settings.animation)}
          onChange={(e) => onChange({ animation: e.target.value === "true" })}
        >
          <option value="true">Bật</option>
          <option value="false">Tắt</option>
        </select>
      </label>
      <label>
        <span>Màu nền</span>
        <select
          value={settings.theme}
          onChange={(e) =>
            onChange({ theme: e.target.value as ReaderSettings["theme"] })
          }
        >
          <option value="black">Đen</option>
          <option value="dark">Xám đậm</option>
          <option value="light">Trắng</option>
        </select>
      </label>
      <p>
        Điện thoại luôn hiển thị một trang. Hiệu ứng tự tắt khi thiết bị bật
        giảm chuyển động.
      </p>
    </div>
  );
}
