"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import clsx from "clsx";

const TABS = [
  { href: "/app", label: "Games", icon: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4.6 3.6 2.6-1.4 4.2H9.8L8.4 10.2 12 7.6Zm0-4.6v4.6m3.6 2.6 4.9-1.6M14.2 14.4l3 4.1M9.8 14.4l-3 4.1M8.4 10.2 3.5 8.6" /> },
  { href: "/app/discover", label: "Discover", icon: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm3.6 5.4-1.8 5.4-5.4 1.8 1.8-5.4 5.4-1.8Z" /> },
  { href: "/app/saved", label: "Saved", icon: <path d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4.6-6.5 4.6v-16a1 1 0 0 1 1-1Z" /> },
  { href: "/app/account", label: "Account", icon: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0" /> },
];

export function TabBar() {
  const path = usePathname();
  // A bettor page belongs to the tab it was opened from (a game, or Discover).
  const [lastRoot, setLastRoot] = useState("/app");
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- remember which tab the bettor page was opened from */
    if (path === "/app" || path.startsWith("/app/game/") || path.startsWith("/app/search")) setLastRoot("/app");
    else if (path.startsWith("/app/discover")) setLastRoot("/app/discover");
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [path]);
  const active = path === "/app" || path.startsWith("/app/game/") || path.startsWith("/app/search") ? "/app" : path.startsWith("/app/bettor") ? lastRoot : TABS.find((t) => t.href !== "/app" && path.startsWith(t.href))?.href;
  return (
    <nav className="safe-bottom pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3">
      <div className="pointer-events-auto flex w-full max-w-[440px] items-center justify-between rounded-full bg-surface/95 p-1.5 shadow-[0_12px_40px_-12px_rgba(16,23,58,.35)] ring-1 ring-line backdrop-blur-md">
        {TABS.map((t) => {
          const on = active === t.href;
          return (
            <Link key={t.href} href={t.href} className="relative flex h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-full" aria-current={on ? "page" : undefined}>
              {on && <motion.span layoutId="tab-pill" className="absolute inset-0 rounded-full bg-brand-soft" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
              <svg width="22" height="22" viewBox="0 0 24 24" className={clsx("relative transition-colors duration-200", on ? "text-brand-ink" : "text-ink-2")} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                {t.icon}
              </svg>
              <span className={clsx("relative text-[11px] font-semibold transition-colors duration-200", on ? "text-brand-ink" : "text-ink-2")}>{t.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
