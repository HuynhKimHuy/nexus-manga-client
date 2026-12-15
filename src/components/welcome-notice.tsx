"use client";

import { useEffect, useId, useRef } from "react";
import { ArrowRight, Mail, Snowflake, Sparkles, TreePine, X } from "lucide-react";
import styles from "./welcome-notice.module.css";

const sessionKey = "nexus-manga:welcome:christmas-2026-12";
let dismissedInMemory = false;
export const contactEmail = "nexusbackdoor@gmail.com";

export function FooterContact() {
  return <div className={styles.contact}><span>Liên hệ & góp ý</span><a href={`mailto:${contactEmail}`}><Mail size={15} aria-hidden="true" />{contactEmail}</a></div>;
}

export function WelcomeNotice() {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element || dismissedInMemory) return;
    try { if (sessionStorage.getItem(sessionKey) === "dismissed") return; } catch { /* Show the notice even if browser storage is unavailable. */ }

    const previousOverflow = document.body.style.overflow;
    const restoreScroll = () => { document.body.style.overflow = previousOverflow; };
    const onClose = () => {
      // Ignore a queued close event if Strict Mode has already reopened it.
      if (element.open) return;
      dismissedInMemory = true;
      try { sessionStorage.setItem(sessionKey, "dismissed"); } catch { /* Memory still prevents repeats during navigation. */ }
      restoreScroll();
    };
    element.addEventListener("close", onClose);
    element.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      element.removeEventListener("close", onClose);
      if (element.open) element.close();
      restoreScroll();
    };
  }, []);

  function dismiss() { dialog.current?.close(); }

  return <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId} aria-describedby={descriptionId}
    onCancel={(event) => { event.preventDefault(); dismiss(); }}
    onClick={(event) => { if (event.target === event.currentTarget) dismiss(); }}>
    <div className={styles.content}>
      <button type="button" className={styles.close} aria-label="Đóng lời chào" onClick={dismiss}><X size={19} /></button>
      <div className={styles.header}><Snowflake className={styles.snowflake} size={95} strokeWidth={1} aria-hidden="true" /><span className={styles.heart}><TreePine size={29} strokeWidth={1.5} aria-hidden="true" /></span><span className={styles.eyebrow}>MERRY CHRISTMAS · NEXUS MANGA</span><h2 id={titleId}>Giáng sinh an lành!</h2><p id={descriptionId}>Chúc bạn một mùa Noel ấm áp, tràn đầy niềm vui và những câu chuyện thật hay.</p></div>
      <div className={styles.message}>
        <p>Chào mọi người! Cảm ơn bạn đã ghé thăm và dành thời gian đọc truyện tại Nexus Manga. Sự đồng hành của bạn là món quà thật đặc biệt với chúng mình trong mùa Giáng sinh này.</p>
        <p>Website hiện vẫn đang trong giai đoạn phát triển và thử nghiệm, nên còn thiếu một số tính năng. Chức năng đọc truyện được ưu tiên hoàn thiện để bạn có trải nghiệm đọc ổn định.</p>
        <div className={styles.update}><Sparkles size={19} aria-hidden="true" /><div><strong>Hẹn bạn ở bản cập nhật cuối tháng 12</strong><p>Dự kiến đến cuối tháng 12/2026, Nexus sẽ bổ sung đầy đủ hơn các tính năng, từng bước loại bỏ các trang có chứa quảng cáo và tiếp tục cải thiện trải nghiệm đọc.</p></div></div>
        <p>Nếu gặp lỗi hoặc có ý tưởng góp ý, hãy gửi lời nhắn cho chúng mình. Mỗi góp ý của bạn đều giúp Nexus tốt hơn từng ngày.</p>
        <a className={styles.email} href={`mailto:${contactEmail}`}><Mail size={15} aria-hidden="true" />{contactEmail}</a>
      </div>
      <div className={styles.actions}><p>Noel vui vẻ, cùng đọc thêm một chương nhé!</p><button type="button" onClick={dismiss}>Bắt đầu đọc truyện<ArrowRight size={17} /></button></div>
    </div>
  </dialog>;
}
