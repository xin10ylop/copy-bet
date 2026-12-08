"use client";

/** A light tap you can feel (Android; iPhones ignore it quietly). Never on reduced motion. */
export function haptic(kind: "tap" | "success" | "warn" = "tap") {
  try {
    if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    navigator.vibrate(kind === "tap" ? 8 : kind === "success" ? [12, 60, 18] : [30, 40, 30]);
  } catch {}
}

/** Once per app open (tab session): true the first time it's asked for a key, false after. */
export function firstThisSession(key: string) {
  try {
    const k = `cb_once_${key}`;
    if (sessionStorage.getItem(k)) return false;
    sessionStorage.setItem(k, "1");
    return true;
  } catch {
    return false;
  }
}
