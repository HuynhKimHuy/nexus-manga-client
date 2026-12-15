"use client";

import { useEffect, useId, useRef } from "react";
import { motion } from "motion/react";
import { X } from "lucide-react";

export function Modal({
  title,
  onClose,
  children,
  className = "",
  closeDisabled = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  closeDisabled?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => {
    const element = dialog.current;
    element?.setAttribute("closedby", closeDisabled ? "none" : "closerequest");
    const cancel = (event: Event) => {
      event.preventDefault();
      if (!closeDisabled) onClose();
    };
    element?.addEventListener("cancel", cancel);
    return () => element?.removeEventListener("cancel", cancel);
  }, [closeDisabled, onClose]);
  return (
    <motion.dialog
      className={`modal ${className}`}
      ref={dialog}
      aria-labelledby={titleId}
      initial={{ opacity: 0, scale: 0.97, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      onKeyDownCapture={(event) => {
        if (closeDisabled && event.key === "Escape") { event.preventDefault(); event.stopPropagation(); }
      }}
      onClick={(event) => {
        if (event.target === dialog.current && !closeDisabled) onClose();
      }}
    >
      <div className="modal-header">
        <h2 id={titleId}>{title}</h2>
        <button
          className="icon-button"
          onClick={onClose}
          disabled={closeDisabled}
          title="Đóng"
          aria-label="Đóng"
        >
          <X size={19} />
        </button>
      </div>
      {children}
    </motion.dialog>
  );
}
