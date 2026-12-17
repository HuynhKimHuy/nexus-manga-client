"use client";

import { useState, type CSSProperties } from "react";
import { Bell, CandyCane, Gift, Pause, Play, Snowflake, TreePine } from "lucide-react";
import { useMotionActivity } from "./motion-activity";
import styles from "./christmas.module.css";

const greeting = "Chúc mừng Giáng sinh vui vẻ";
const christmasIcons = [TreePine, Gift, Bell, CandyCane];

export function ChristmasGreeting() {
  const [paused, setPaused] = useState(false);
  const { observe, active } = useMotionActivity();

  return (
    <div ref={observe} className={styles.greeting} data-motion-paused={!active || undefined}>
      <p className="sr-only">{greeting}</p>
      <div className={styles.marquee} aria-hidden="true">
        <div className={`${styles.track} ${paused ? styles.paused : ""}`}>
          {[0, 1].map((group) => (
            <div className={styles.trackGroup} key={group}>
              {christmasIcons.map((Icon, item) => (
                <span className={styles.greetingItem} key={item}>
                  <Icon className={styles.christmasIcon} size={19} strokeWidth={1.7} />
                  <span>{greeting}</span>
                  <Snowflake className={styles.greetingSnowflake} size={14} />
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
      <button
        type="button"
        className={styles.motionButton}
        onClick={() => setPaused(!paused)}
        aria-label={paused ? "Chạy lời chúc Giáng sinh" : "Tạm dừng lời chúc Giáng sinh"}
        aria-pressed={paused}
        title={paused ? "Chạy lời chúc" : "Tạm dừng lời chúc"}
      >
        {paused ? <Play size={12} /> : <Pause size={12} />}
      </button>
    </div>
  );
}

export function HomeSnow() {
  const { observe, active } = useMotionActivity();
  return (
    <div ref={observe} className={styles.snow} data-motion-paused={!active || undefined} aria-hidden="true" data-home-snow>
      {Array.from({ length: 36 }, (_, index) => (
        <i
          key={index}
          style={{
            "--left": `${((index * 37) % 100) + 0.5}%`,
            "--size": `${2 + (index % 4)}px`,
            "--duration": `${12 + (index % 9)}s`,
            "--delay": `${-(index * 1.7)}s`,
            "--drift": `${(index % 2 ? 1 : -1) * (20 + (index % 5) * 10)}px`,
          } as CSSProperties}
        />
      ))}
    </div>
  );
}
