"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import clsx from "clsx";
import { useApi } from "@/lib/client/api";
import { useNow } from "@/lib/client/useNow";
import { haptic } from "@/lib/client/feel";
import { type SavedGame, refreshSaved, removeSaved, restoreSaved, useHydrated, useSaved } from "@/lib/client/saved";
import { BookmarkIcon, GameRow, LiveDot, dayLabel, isLive } from "@/components/app/games/parts";
import { SearchButton } from "@/components/app/SearchButton";
import { ButtonLink } from "@/components/ui/Button";
import type { GameSummary, GamesResponse } from "@/lib/games";

/** A game that kicked off this long ago and is no longer listed has ended. */
const LIVE_MS = 3.5 * 3600_000;

type Row = { item: SavedGame; g: GameSummary; live: boolean; ended: boolean };

export function Saved() {
  const ready = useHydrated();
  const saved = useSaved();
  const now = useNow(30_000);
  // The games list carries fresh counts for everything still on Polymarket; only fetch it when there's something saved.
  const { data, reload } = useApi<GamesResponse>(saved.length ? "/api/games" : null, 60_000);
  const [removed, setRemoved] = useState<SavedGame | null>(null);

  useEffect(() => {
    if (data) refreshSaved(data.games);
  }, [data]);
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && reload(), 120_000);
    return () => clearInterval(t);
  }, [reload]);
  useEffect(() => {
    if (!removed) return;
    const t = setTimeout(() => setRemoved(null), 4000);
    return () => clearTimeout(t);
  }, [removed]);

  const sections = useMemo(() => {
    const fresh = new Map((data?.games ?? []).map((g) => [g.slug, g]));
    const rows: Row[] = saved.map((item) => {
      const g = fresh.get(item.game.slug) ?? item.game;
      const started = now !== null && Date.parse(g.startTime) <= now;
      const ended = started && !fresh.has(g.slug) && (!!data || Date.parse(g.startTime) < (now ?? 0) - LIVE_MS);
      return { item, g, live: !ended && isLive(g, now), ended };
    });
    const out: { label: string; rows: Row[] }[] = [];
    const live = rows.filter((r) => r.live);
    if (live.length) out.push({ label: "Live now", rows: live });
    for (const r of rows) {
      if (r.live || r.ended) continue;
      const label = now === null ? "Upcoming" : dayLabel(r.g.startTime, now);
      const last = out[out.length - 1];
      if (last && last.label === label) last.rows.push(r);
      else out.push({ label, rows: [r] });
    }
    const ended = rows.filter((r) => r.ended).reverse();
    if (ended.length) out.push({ label: "Ended", rows: ended });
    return out;
  }, [saved, data, now]);

  const unsave = (item: SavedGame) => {
    haptic();
    removeSaved([item.game.slug]);
    setRemoved(item);
  };
  const undo = () => {
    if (!removed) return;
    haptic("success");
    restoreSaved(removed);
    setRemoved(null);
  };
  const clearEnded = (rows: Row[]) => {
    haptic();
    removeSaved(rows.map((r) => r.item.game.slug));
  };

  return (
    <div>
      <header className="flex items-center justify-end pt-2">
        <SearchButton />
      </header>
      <h1 className="display mt-6 text-[40px] sm:text-[48px]">Saved</h1>
      <p className="mt-2 max-w-[440px] text-[16px] text-ink-2">Games you saved, with how many top bettors are on each right now. They&apos;re kept on this device and clear a few days after the game.</p>

      {!ready ? null : saved.length === 0 ? (
        <div className="mt-6 rounded-[28px] bg-surface p-8 text-center">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-brand-soft text-brand-ink">
            <BookmarkIcon on={false} size={28} />
          </span>
          <div className="title mt-4 text-[22px]">No saved games yet</div>
          <p className="mx-auto mt-2 max-w-[320px] text-[16px] text-ink-2">Open a game and tap the bookmark at the top. It shows up here so you can check who&apos;s on it as kick-off gets closer.</p>
          <ButtonLink href="/app" size="lg" className="mt-6">
            Browse games
          </ButtonLink>
        </div>
      ) : (
        sections.map((s) => (
          <section key={s.label} className="mt-7">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink-2">
              {s.label === "Live now" && <LiveDot />}
              {s.label}
              <span className="text-ink-3">· {s.rows.length}</span>
              {s.label === "Ended" && (
                <button onClick={() => clearEnded(s.rows)} className="press ml-auto rounded-full px-3 py-1 text-[14px] font-semibold text-brand-ink">
                  Clear
                </button>
              )}
            </h2>
            <ul className="mt-3 overflow-hidden rounded-[24px] bg-surface">
              <AnimatePresence initial={false}>
                {s.rows.map((r, i) => (
                  <motion.li key={r.item.game.slug} layout exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className={clsx("flex items-stretch", i > 0 && "border-t border-line", r.ended && "opacity-70")}>
                    <GameRow g={r.g} live={r.live} ended={r.ended} compact />
                    <button
                      onClick={() => unsave(r.item)}
                      aria-label={`Remove ${r.g.teams[0].short} vs ${r.g.teams[1].short} from Saved`}
                      className="press flex w-12 shrink-0 items-center justify-center pr-1 text-brand active:bg-surface-2"
                    >
                      <BookmarkIcon on size={20} />
                    </button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </section>
        ))
      )}

      {ready && saved.length > 0 && (
        <p className="mt-8 px-2 text-center text-[13px] text-ink-3">
          Counts update every couple of minutes while this screen is open. <Link href="/app" className="font-semibold text-brand-ink">Find more games</Link>
        </p>
      )}

      <AnimatePresence>
        {removed && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.2 }}
            role="status"
            className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+96px)] z-40 mx-auto flex w-[calc(100%-32px)] max-w-[408px] items-center gap-3 rounded-2xl bg-ink py-2 pr-2 pl-4 text-bg shadow-lg"
          >
            <span className="min-w-0 flex-1 truncate text-[15px] font-medium">
              Removed {removed.game.teams[0].short} vs {removed.game.teams[1].short}
            </span>
            <button onClick={undo} className="press shrink-0 rounded-xl px-3 py-2 text-[15px] font-semibold text-lime">
              Undo
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
