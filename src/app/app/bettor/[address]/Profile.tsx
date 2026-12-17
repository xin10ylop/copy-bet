"use client";
import { LoadError } from "@/components/ui/LoadError";
import { Delayed, SlowHint } from "@/components/ui/Delayed";
import { prefetch, useApi } from "@/lib/client/api";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import clsx from "clsx";
import { Avatar } from "@/components/ui/Avatar";
import { Segmented } from "@/components/ui/Segmented";
import { Ticker } from "@/components/ui/Ticker";
import { SportIcon } from "@/components/SportIcon";
import { type BettorStats, type TimingKey, TIMEFRAMES, filterToParams, formatOdds, formatPct, formatUsd, paramsToFilter } from "@/lib/filters";
import { leagueLabel, sportLabel } from "@/lib/sports";
import type { BettorProfile } from "@/lib/server/stats";

type Data = BettorProfile;

export function Profile({ address }: { address: string }) {
  const sp = useSearchParams();
  const router = useRouter();
  const filter = useMemo(() => paramsToFilter(sp), [sp]);
  const key = filterToParams(filter).toString();
  const valid = /^0x[0-9a-f]{40}$/.test(address);
  const { data, error, retryable, pending, reload } = useApi<Data>(valid ? `/api/bettors/${address}?${key}` : null, 60_000);
  // Once this view is loaded, quietly load the other timeframes too, so switching is instant.
  const loaded = !!data && !pending;
  useEffect(() => {
    if (!loaded || !valid) return;
    for (const t of TIMEFRAMES) if (t.key !== filter.timeframe) prefetch(`/api/bettors/${address}?${filterToParams({ ...filter, timeframe: t.key })}`);
  }, [loaded, valid, address, filter]);
  // Opened from a game: their record in that game's sport first, everything one tap away.
  const [scope, setScope] = useState<"filter" | "all">("filter");

  const setParams = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) p.delete(k);
      else p.set(k, v);
    }
    // same page, new view: update the URL in place (no trip to the server, nothing reloads)
    history.replaceState(null, "", `/app/bettor/${address}${p.toString() ? `?${p}` : ""}`);
  };

  if (!valid) return <ErrorState message="This link doesn't contain a valid bettor ID, so there's no record to show. Open a game to see its bettors instead." retryable={false} onRetry={reload} />;
  if (error && !data) return <ErrorState message={error} retryable={retryable} onRetry={reload} />;
  if (!data)
    return (
      <Delayed>
        <ProfileSkeleton />
        <SlowHint ms={1200} text="Reading this bettor's bets from Polymarket. First visits take a few seconds." />
      </Delayed>
    );

  const narrowed = data.narrowed;
  const view = narrowed && scope === "filter" ? data.filtered : data.everything;
  const scopeSports = narrowed && scope === "filter" ? filter.sports : [];
  const scopeTiming = narrowed && scope === "filter" ? filter.timing : [];
  const positions = data.positions.filter((p) => (!scopeSports.length || scopeSports.includes(p.sport as never)) && (!scopeTiming.length || scopeTiming.includes(p.timing as TimingKey)));
  const recent = data.recent.filter((p) => (!scopeSports.length || scopeSports.includes(p.sport as never)) && (!scopeTiming.length || scopeTiming.includes(p.timing as TimingKey)));

  return (
    <div className="pb-24">
      {/* Top bar */}
      <div className="flex items-center justify-between pt-2">
        <button onClick={() => (history.length > 1 ? router.back() : router.push("/app"))} aria-label="Back" className="press flex h-11 w-11 items-center justify-center rounded-full bg-surface">
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
            <path d="M12 4 6 10l6 6" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <ShareButton name={data.bettor.name} />
      </div>

      {/* Identity */}
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} className="mt-5 flex items-center gap-4">
        <Avatar address={data.bettor.address} src={data.bettor.profileImage} name={data.bettor.name} size={72} />
        <div className="min-w-0">
          <h1 className="title truncate text-[28px] leading-tight">{data.bettor.name}</h1>
          <div className="mt-1.5 text-[14px] font-medium text-ink-2">On Polymarket&apos;s sports leaderboard</div>
        </div>
      </motion.div>

      {data.bettor.historyTruncated && filter.timeframe === "all" && (
        <div className="mt-4 rounded-2xl bg-surface-2 px-4 py-3 text-[14px] text-ink-2">Very active account: all-time figures cover their most recent bets only. 7-day and 30-day figures are complete.</div>
      )}

      {/* Timeframe */}
      <div className="mt-6">
        <Segmented value={filter.timeframe} onChange={(tf) => setParams({ tf: tf === "30d" ? null : tf })} options={TIMEFRAMES.map((t) => ({ key: t.key, label: t.long }))} className="w-full" />
      </div>

      <div aria-busy={pending} className={clsx("transition-opacity duration-200", pending && "opacity-60")}>
      {narrowed && (
        <div className="mt-3">
          <Segmented
            value={scope}
            onChange={setScope}
            options={[
              { key: "filter", label: filter.sports.length === 1 ? sportLabel(filter.sports[0]) : "This sport" },
              { key: "all", label: "All sports" },
            ]}
            className="w-full"
            size="sm"
          />
        </div>
      )}
      <HeroStats s={view} />

      <AnimatePresence mode="wait">
        <motion.div key={scope} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
          <SportsBlock s={view} activeSports={filter.sports} onPick={(sport) => setParams({ s: filter.sports.length === 1 && filter.sports[0] === sport ? null : sport })} />
          <PositionsBlock positions={positions} stored={data.positions.length} total={Math.max(data.bettor.openCount ?? 0, data.positions.length)} />
          <RecentBlock recent={recent} settled={view.bets} sport={scopeSports.length === 1 ? sportLabel(scopeSports[0]) : null} />
        </motion.div>
      </AnimatePresence>

      </div>

    </div>
  );
}

function HeroStats({ s }: { s: BettorStats }) {
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="mt-3 rounded-[28px] bg-surface p-5">
      <div className="text-[14px] font-semibold text-ink-3">Return on investment</div>
      <Ticker value={s.roi} format={(n) => formatPct(n)} className={clsx("display num mt-1 block text-[56px]", s.roi >= 0 ? "text-win" : "text-loss")} />
      <div className="mt-4 grid grid-cols-3 gap-2">
        <Mini label="Profit" value={<span className="money">{formatUsd(s.profit)}</span>} tone={s.profit >= 0 ? "win" : "loss"} />
        <Mini label="Win rate" value={`${s.winRate.toFixed(0)}%`} />
        <Mini label="Bets" value={s.bets.toLocaleString("en-US")} />
      </div>
      <div className="mt-3 text-[13px] text-ink-3"><span className="money">{formatUsd(s.staked)}</span> staked on settled bets</div>
    </motion.div>
  );
}

function Mini({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "win" | "loss" }) {
  return (
    <div className="rounded-2xl bg-surface-2 px-3 py-3">
      <div className={clsx("num text-[18px] font-semibold", tone === "win" && "text-win", tone === "loss" && "text-loss")}>{value}</div>
      <div className="text-[12px] font-medium text-ink-3">{label}</div>
    </div>
  );
}

function Block({ title, hint, children }: { title: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-baseline justify-between px-1">
        <h2 className="title text-[20px]">{title}</h2>
        {hint && <span className="text-[13px] text-ink-3">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

function SportsBlock({ s, activeSports, onPick }: { s: BettorStats; activeSports: string[]; onPick: (sport: string) => void }) {
  if (!s.sports.length) return <Block title="Sports they bet on"><EmptyCard text="No settled bets in this period." /></Block>;
  const maxAbs = Math.max(...s.sports.map((x) => Math.abs(x.roi)), 1);
  return (
    <Block title="Sports they bet on" hint="Tap to filter">
      <div className="space-y-2">
        {s.sports.map((x, i) => (
          <motion.button
            key={x.sport}
            onClick={() => onPick(x.sport)}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.04 }}
            className={clsx("press flex w-full items-center gap-3 rounded-[22px] p-3 text-left", activeSports.includes(x.sport as never) ? "bg-brand-soft ring-2 ring-brand-ink" : "bg-surface")}
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-surface-2">
              <SportIcon sport={x.sport} size={22} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[16px] font-semibold">{sportLabel(x.sport)}</span>
                <span className={clsx("num text-[16px] font-semibold", x.roi >= 0 ? "text-win" : "text-loss")}>{formatPct(x.roi)}</span>
              </span>
              <span className="mt-1.5 flex items-center gap-2">
                <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                  <motion.span initial={{ width: 0 }} animate={{ width: `${(Math.abs(x.roi) / maxAbs) * 100}%` }} transition={{ duration: 0.8, delay: 0.1 + i * 0.04, ease: [0.22, 1, 0.36, 1] }} className={clsx("absolute inset-y-0 left-0 rounded-full", x.roi >= 0 ? "bg-win" : "bg-loss")} />
                </span>
                <span className="num shrink-0 text-[12px] text-ink-3">
                  {x.bets} bets · {Math.round(x.share * 100)}% · <span className="money">{formatUsd(x.profit)}</span>
                </span>
              </span>
            </span>
          </motion.button>
        ))}
      </div>
    </Block>
  );
}


function PositionsBlock({ positions, stored, total }: { positions: Data["positions"]; stored: number; total: number }) {
  const [all, setAll] = useState(false);
  const list = all ? positions : positions.slice(0, 6);
  // Only the largest open bets are loaded; say so when there are more.
  const narrowed = positions.length !== stored;
  return (
    <Block title="Open bets" hint={narrowed ? `${positions.length} match · ${total} live` : `${total} live${total > stored ? ` · ${stored} largest shown` : ""}`}>
      {positions.length === 0 ? (
        <EmptyCard text="No open bets that match right now." />
      ) : (
        <div className="overflow-hidden rounded-[22px] bg-surface">
          {list.map((p, i) => (
            <div key={p.id} className={clsx("flex items-center gap-3 p-4", i > 0 && "border-t border-line")}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-surface-2">
                <SportIcon sport={p.sport} size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-1.5 text-[15px] font-semibold">
                  <span className="min-w-0 truncate">{p.bet.selection}</span>
                  <span className="num shrink-0 text-ink-3">@ {formatOdds(p.avgPrice)}</span>
                </span>
                <span className="block truncate text-[13px] text-ink-3">
                  {p.bet.market} · {p.bet.event || leagueLabel(p.league)}{p.gameStartAt ? ` · ${gameTime(p.gameStartAt)}` : ""}
                </span>
              </span>
              {/* Like a bet slip: what they staked and what it returns if it wins. No live profit:
                  that moves with the market price, which a sportsbook bettor can't trade on. */}
              <span className="shrink-0 text-right">
                <span className="num money block text-[15px] font-semibold">{formatUsd(p.cost)}</span>
                <span className="num money block text-[12px] text-ink-3">returns {formatUsd(p.size)}</span>
              </span>
            </div>
          ))}
        </div>
      )}
      {positions.length > 6 && (
        <button onClick={() => setAll(!all)} className="mt-2 min-h-11 w-full py-3 text-[14px] font-semibold text-brand-ink">
          {all ? "Show less" : `Show all ${positions.length}`}
        </button>
      )}
    </Block>
  );
}

function RecentBlock({ recent, settled, sport }: { recent: Data["recent"]; settled: number; sport: string | null }) {
  const what = sport ? `${sport.toLowerCase()} ` : "";
  if (!recent.length)
    return (
      <Block title="Recent results">
        <EmptyCard text={settled > 0 ? `Their latest settled ${what}bets are still being read from Polymarket. They'll show here after their next update.` : `No settled ${what}bets to show.`} />
      </Block>
    );
  return (
    <Block title="Recent results">
      <div className="overflow-hidden rounded-[22px] bg-surface">
        {recent.slice(0, 12).map((r, i) => (
          <div key={r.id} className={clsx("flex items-center gap-3 p-4", i > 0 && "border-t border-line")}>
            <span className={clsx("flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[13px] font-bold", r.pnl > 0 ? "bg-win-soft text-win" : "bg-loss-soft text-loss")}>{r.pnl > 0 ? "W" : "L"}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold">{r.bet.selection}</span>
              <span className="block truncate text-[13px] text-ink-3">
                {r.bet.market} · {r.bet.event || leagueLabel(r.league)} · <span className="money">{formatUsd(r.cost)}</span> staked
              </span>
            </span>
            <span className={clsx("num text-[15px] font-semibold", r.pnl >= 0 ? "text-win" : "text-loss")}>
              {r.pnl >= 0 ? "+" : ""}
              <span className="money">{formatUsd(r.pnl)}</span>
            </span>
          </div>
        ))}
      </div>
    </Block>
  );
}

function gameTime(iso: string) {
  const d = new Date(iso);
  const diff = d.getTime() - Date.now();
  if (diff < 0 && diff > -4 * 3600_000) return "Live now";
  if (diff > 0 && diff < 24 * 3600_000) return `in ${Math.max(1, Math.round(diff / 3600_000))}h`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function EmptyCard({ text }: { text: string }) {
  return <div className="rounded-[22px] bg-surface p-5 text-[15px] text-ink-3">{text}</div>;
}

function ShareButton({ name }: { name: string }) {
  const [note, setNote] = useState<string | null>(null);
  const say = (text: string) => {
    setNote(text);
    setTimeout(() => setNote(null), 2600);
  };
  const share = async () => {
    const url = location.origin + location.pathname;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${name} on CopyBet`, url });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return; // they closed the share sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      say("Link copied");
    } catch {
      say("Couldn't copy the link. Copy it from the address bar.");
    }
  };
  return (
    <div className="relative">
      <button onClick={share} aria-label={`Share ${name}'s profile`} className="press flex h-11 w-11 items-center justify-center rounded-full bg-surface">
        <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
          <path d="M10 13V3M10 3 6.5 6.5M10 3l3.5 3.5M4 11v4.5A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5V11" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div role="status" aria-live="polite" className="absolute top-full right-0 z-30 mt-2">
        {note && <div className="w-max max-w-[260px] rounded-2xl bg-ink px-3.5 py-2 text-[13px] font-semibold text-bg shadow-lg">{note}</div>}
      </div>
    </div>
  );
}

function ErrorState({ message, onRetry, retryable = true }: { message: string; onRetry: () => void; retryable?: boolean }) {
  return (
    <div className="pt-16">
      <LoadError message={message} onRetry={onRetry} retryable={retryable} />
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div className="pt-16">
      <div className="flex items-center gap-4">
        <div className="h-[72px] w-[72px] skeleton rounded-full" />
        <div className="space-y-2">
          <div className="h-6 w-40 skeleton rounded-full" />
          <div className="h-4 w-28 skeleton rounded-full" />
        </div>
      </div>
      <div className="mt-8 h-12 skeleton rounded-full" />
      <div className="mt-3 h-56 skeleton rounded-[28px]" />
      <div className="mt-8 h-40 skeleton rounded-[28px]" />
    </div>
  );
}
