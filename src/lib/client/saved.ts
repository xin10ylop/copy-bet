"use client";
import { useSyncExternalStore } from "react";
import type { GameSummary } from "@/lib/games";

/**
 * Games the viewer starred, kept on this device (no account needed).
 * Each entry keeps a copy of the game as it was when saved, so it can still be listed
 * after Polymarket drops it from the live list.
 */
export interface SavedGame {
  game: GameSummary;
  savedAt: number;
}

const KEY = "cb_saved_games";
/** Finished games drop off this long after kick-off. */
const KEEP_MS = 4 * 86_400_000;

let cache: SavedGame[] | null = null;
const listeners = new Set<() => void>();
const EMPTY: SavedGame[] = [];

function read(): SavedGame[] {
  if (cache) return cache;
  let list: SavedGame[] = [];
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (Array.isArray(parsed)) list = parsed.filter((x): x is SavedGame => !!x && typeof x === "object" && typeof (x as SavedGame).game?.slug === "string");
  } catch {}
  const cutoff = Date.now() - KEEP_MS;
  cache = list.filter((x) => Date.parse(x.game.startTime) > cutoff);
  if (cache.length !== list.length)
    try {
      localStorage.setItem(KEY, JSON.stringify(cache)); // quietly: this runs during render, so no listeners
    } catch {}
  return cache;
}

function write(next: SavedGame[]) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    cache = null;
    l();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

/** Every saved game, soonest kick-off first. */
export const useSaved = () => useSyncExternalStore(subscribe, read, () => EMPTY);

export function useIsSaved(slug: string) {
  return useSyncExternalStore(
    subscribe,
    () => read().some((x) => x.game.slug === slug),
    () => false,
  );
}

/** Copy only the summary fields (a game page passes its full detail). */
const summary = (g: GameSummary): GameSummary => ({
  slug: g.slug,
  league: g.league,
  leagueName: g.leagueName,
  leagueLogo: g.leagueLogo,
  sport: g.sport,
  startTime: g.startTime,
  live: g.live,
  teams: g.teams,
  odds: g.odds,
  topCount: g.topCount,
  split: g.split,
});

/** Save or unsave a game. Returns true when it is now saved. */
export function toggleSaved(g: GameSummary) {
  const list = read();
  if (list.some((x) => x.game.slug === g.slug)) {
    write(list.filter((x) => x.game.slug !== g.slug));
    return false;
  }
  write([...list, { game: summary(g), savedAt: Date.now() }].sort((a, b) => Date.parse(a.game.startTime) - Date.parse(b.game.startTime)));
  return true;
}

export function removeSaved(slugs: string[]) {
  const drop = new Set(slugs);
  write(read().filter((x) => !drop.has(x.game.slug)));
}

/** Put back a game that was just removed (Undo). */
export function restoreSaved(item: SavedGame) {
  const list = read().filter((x) => x.game.slug !== item.game.slug);
  write([...list, item].sort((a, b) => Date.parse(a.game.startTime) - Date.parse(b.game.startTime)));
}

/** Refresh the stored copies from the latest games list (counts, odds, start time). Writes only on change. */
export function refreshSaved(fresh: GameSummary[]) {
  const bySlug = new Map(fresh.map((g) => [g.slug, g]));
  let changed = false;
  const next = read().map((x) => {
    const f = bySlug.get(x.game.slug);
    if (!f) return x;
    const game = summary(f);
    if (JSON.stringify(game) === JSON.stringify(x.game)) return x;
    changed = true;
    return { ...x, game };
  });
  if (changed) write(next);
}

const noop = () => () => {};
/** False during the server render and hydration, true after: avoids flashing "nothing saved". */
export const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);
