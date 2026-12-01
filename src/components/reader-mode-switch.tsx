"use client";

import { BookOpen, Rows3 } from "lucide-react";
import type { ReaderSettings } from "@/lib/types";

export function ReaderModeSwitch({
  value,
  onChange,
  compact = false,
}: {
  value: ReaderSettings["mode"];
  onChange: (mode: ReaderSettings["mode"]) => void;
  compact?: boolean;
}) {
  return (
    <div
      className={`segmented reader-mode-switch ${compact ? "compact" : ""}`}
      role="group"
      aria-label="Chế độ đọc"
    >
      {(
        [
          { mode: "book", label: "Lật trang", icon: BookOpen },
          { mode: "scroll", label: "Cuộn dọc", icon: Rows3 },
        ] as const
      ).map(({ mode, label, icon: Icon }) => (
        <button
          key={mode}
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={value === mode}
          className={value === mode ? "active" : ""}
          onClick={() => onChange(mode)}
        >
          <Icon size={16} />
          {!compact && <span>{label}</span>}
        </button>
      ))}
    </div>
  );
}
