"use client";
/* eslint-disable @next/next/no-img-element */
import clsx from "clsx";
import { useState } from "react";
import type { GameSummary, GameTeam } from "@/lib/games";

/** Team crest, or the team's initial on its colour when there's no logo (or it fails to load). */
export function TeamLogo({ team, size = 36, className }: { team: GameTeam; size?: number; className?: string }) {
  const [broken, setBroken] = useState(false);
  if (team.logo && !broken)
    return <img src={team.logo} alt="" width={size} height={size} loading="lazy" onError={() => setBroken(true)} className={clsx("shrink-0 object-contain", className)} style={{ width: size, height: size }} />;
  return (
    <span aria-hidden className={clsx("flex shrink-0 items-center justify-center rounded-full font-bold text-white", className)} style={{ width: size, height: size, fontSize: size * 0.42, background: team.color ?? "#545c80" }}>
      {team.short.slice(0, 1)}
    </span>
  );
}

/** Small league badge (Polymarket's league image). */
export function LeagueLogo({ src, size = 16, className }: { src: string | null; size?: number; className?: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return null;
  return <img src={src} alt="" width={size} height={size} loading="lazy" onError={() => setBroken(true)} className={clsx("shrink-0 rounded-full object-cover", className)} style={{ width: size, height: size }} />;
}

const DAY = 86_400_000;
const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** "Today", "Tomorrow" or "Sunday 14 Dec", in the viewer's time zone. */
export function dayLabel(iso: string, now: number) {
  const days = Math.round((startOfDay(Date.parse(iso)) - startOfDay(now)) / DAY);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return new Date(iso).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
}

/** Kickoff clock time, "20:00" / "8:00 PM" per the viewer's locale. */
export const kickoff = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** "in 2h 15m", "in 12m", "Starting" */
export function countdown(iso: string, now: number) {
  const m = Math.round((Date.parse(iso) - now) / 60_000);
  if (m <= 0) return "Starting";
  if (m < 60) return `in ${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `in ${h}h${m % 60 ? ` ${m % 60}m` : ""}`;
  return `in ${Math.round(h / 24)}d`;
}

export const isLive = (g: Pick<GameSummary, "startTime" | "live">, now: number | null) => g.live || (now !== null && Date.parse(g.startTime) <= now);

/** Odds as a percentage, "62%". */
export const pct = (p: number | null) => (p === null ? "–" : `${Math.round(p * 100)}%`);

export function LiveDot({ className }: { className?: string }) {
  return (
    <span className={clsx("relative flex h-2 w-2", className)} aria-hidden>
      <span className="absolute inset-0 animate-ping rounded-full bg-loss opacity-60 motion-reduce:hidden" />
      <span className="relative h-2 w-2 rounded-full bg-loss" />
    </span>
  );
}

/**
 * How the top bettors split across the result: a bar in team colours (draw in grey).
 * Only bettors with a clear side count; the rest are on other markets.
 */
export function SplitBar({ g, className, tone = "light" }: { g: GameSummary; className?: string; tone?: "light" | "brand" }) {
  const total = g.split.a + g.split.b + g.split.draw;
  if (!total) return null;
  const parts = [
    { n: g.split.a, color: tone === "brand" ? "var(--lime)" : (g.teams[0].color ?? "var(--brand)") },
    { n: g.split.draw, color: tone === "brand" ? "rgba(255,255,255,.35)" : "var(--surface-3)" },
    { n: g.split.b, color: tone === "brand" ? "#fff" : (g.teams[1].color ?? "var(--ink)") },
  ].filter((p) => p.n > 0);
  return (
    <div className={clsx("flex h-2 gap-[3px] overflow-hidden rounded-full", className)} aria-hidden>
      {parts.map((p, i) => (
        <span key={i} className="h-full rounded-full" style={{ flexGrow: p.n, background: p.color }} />
      ))}
    </div>
  );
}
