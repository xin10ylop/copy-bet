"use client";
import { useCallback, useEffect, useState } from "react";
import { MotionConfig } from "motion/react";

const PRIVATE_KEY = "cb_private";

/** App-wide feel: instant press states on iPhone, and the hide-amounts setting. Renders nothing. */
export function Feel() {
  useEffect(() => {
    // iOS Safari only applies :active styles once the page listens to touchstart
    const noop = () => {};
    document.addEventListener("touchstart", noop, { passive: true });
    try {
      if (localStorage.getItem(PRIVATE_KEY) === "1") document.documentElement.dataset.private = "";
    } catch {}
    return () => document.removeEventListener("touchstart", noop);
  }, []);
  return null;
}

/** One tap hides every dollar amount (for when someone's looking over your shoulder). Remembered on this device. */
export function usePrivateMode() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads a device setting after mount
    setOn(document.documentElement.hasAttribute("data-private"));
  }, []);
  const toggle = useCallback(() => {
    const next = !document.documentElement.hasAttribute("data-private");
    if (next) document.documentElement.dataset.private = "";
    else delete document.documentElement.dataset.private;
    try {
      localStorage.setItem(PRIVATE_KEY, next ? "1" : "0");
    } catch {}
    setOn(next);
  }, []);
  return [on, toggle] as const;
}

export function EyeIcon({ off, size = 20 }: { off: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M4 4l16 16" />}
    </svg>
  );
}

/** When the phone asks for less motion, every motion animation drops its movement and keeps only fades. */
export function MotionPrefs({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
