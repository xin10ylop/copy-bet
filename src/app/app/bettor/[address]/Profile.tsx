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
import { SportIcon } from "@/components/SportIcon";
import {
  type BettorStats,
  type TimingKey,
  TIMEFRAMES,
  TIMINGS,
  filterToParams,
  formatOdds,
  formatPct,
  formatUsd,
  paramsToFilter,
} from "@/lib/filters";
import { COVERED_SPORTS, leagueLabel, sportLabel } from "@/lib/sports";
import { haptic } from "@/lib/client/feel";
import { useNow } from "@/lib/client/useNow";
import type { BettorProfile } from "@/lib/server/stats";

type Data = BettorProfile;
type Combo = Data["combos"]["recent"][number];

export function Profile({ address }: { address: string }) {
  const sp = useSearchParams();
  const router = useRouter();
  const filter = useMemo(() => paramsToFilter(sp), [sp]);
  const key = filterToParams(filter).toString();
  const valid = /^0x[0-9a-f]{40}$/.test(address);
  const { data, error, retryable, pending, reload } = useApi<Data>(
    valid ? `/api/bettors/${address}?${key}` : null,
    60_000,
  );
  // Once this view is loaded, quietly load the other timeframes too, so switching is instant.
  const loaded = !!data && !pending;
  useEffect(() => {
    if (!loaded || !valid) return;
    for (const t of TIMEFRAMES)
      if (t.key !== filter.timeframe)
        prefetch(
          `/api/bettors/${address}?${filterToParams({ ...filter, timeframe: t.key })}`,
        );
  }, [loaded, valid, address, filter]);
  // Opened from a game: their record in that game's sport first, everything one tap away.

  const setParams = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) p.delete(k);
      else p.set(k, v);
    }
    // same page, new view: update the URL in place (no trip to the server, nothing reloads)
    history.replaceState(
      null,
      "",
      `/app/bettor/${address}${p.toString() ? `?${p}` : ""}`,
    );
  };

  if (!valid)
    return (
      <ErrorState
        message="This link doesn't contain a valid bettor ID, so there's no record to show. Open a game to see its bettors instead."
        retryable={false}
        onRetry={reload}
      />
    );
  if (error && !data)
    return (
      <ErrorState message={error} retryable={retryable} onRetry={reload} />
    );
  if (!data)
    return (
      <Delayed>
        <ProfileSkeleton />
        <SlowHint
          ms={1200}
          text="Reading this bettor's bets from Polymarket. First visits take a few seconds."
        />
      </Delayed>
    );

  const narrowed = data.narrowed;
  // Open bets and recent results stay on the chosen sport; the card at the top compares it with all their sports.
  const inFilter = (p: { sport: string; timing: string }) =>
    (!filter.sports.length || filter.sports.includes(p.sport as never)) &&
    (!filter.timing.length || filter.timing.includes(p.timing as TimingKey));
  const positions = data.positions.filter(inFilter);
  const recent = data.recent.filter(inFilter);
  // A combo belongs to a sport when any of its picks is in it.
  const comboIn = (c: Combo) =>
    (!filter.sports.length ||
      c.legSports.some((sp) => filter.sports.includes(sp as never))) &&
    (!filter.timing.length || filter.timing.includes(c.timing as TimingKey));
  const recentCombos = data.combos.recent.filter(comboIn);
  const openCombos = data.combos.open.filter(comboIn);
  const sportName =
    filter.sports.length === 1 ? sportLabel(filter.sports[0]) : null;

  return (
    <div className="pb-24">
      {/* Top bar */}
      <div className="flex items-center justify-between pt-2">
        <button
          onClick={() =>
            history.length > 1 ? router.back() : router.push("/app")
          }
          aria-label="Back"
          className="press flex h-11 w-11 items-center justify-center rounded-full bg-surface"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
            <path
              d="M12 4 6 10l6 6"
              stroke="currentColor"
              strokeWidth="2"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <ShareButton name={data.bettor.name} />
      </div>

      {/* Identity */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="mt-3 flex items-center gap-3"
      >
        <Avatar
          address={data.bettor.address}
          src={data.bettor.profileImage}
          name={data.bettor.name}
          size={52}
        />
        <div className="min-w-0">
          <h1 className="title truncate text-[24px] leading-tight">
            {data.bettor.name}
          </h1>
          <div className="mt-0.5 text-[13px] font-medium text-ink-3">
            On Polymarket&apos;s sports leaderboard
          </div>
        </div>
      </motion.div>

      {data.bettor.historyTruncated && filter.timeframe === "all" && (
        <div className="mt-4 rounded-2xl bg-surface-2 px-4 py-3 text-[14px] text-ink-2">
          Very active account: all-time figures cover their most recent bets
          only. 7-day and 30-day figures are complete.
        </div>
      )}

      {/* Timeframe */}
      <div className="mt-4">
        <Segmented
          value={filter.timeframe}
          onChange={(tf) => setParams({ tf: tf === "30d" ? null : tf })}
          options={TIMEFRAMES.map((t) => ({ key: t.key, label: t.long }))}
          className="w-full"
        />
      </div>

      <div
        aria-busy={pending}
        className={clsx(
          "transition-opacity duration-200",
          pending && "opacity-60",
        )}
      >
        {narrowed ? (
          <CompareCard
            a={data.filtered}
            b={data.everything}
            title={
              filter.sports.length
                ? filter.sports.map(sportLabel).join(" + ")
                : "Your filter"
            }
            sub={
              filter.timing.length
                ? filter.timing
                    .map((t) => TIMINGS.find((x) => x.key === t)?.label ?? t)
                    .join(" · ")
                : "Only these bets"
            }
            timeframe={filter.timeframe}
          />
        ) : (
          <HeroStats s={data.everything} />
        )}

        <AnimatePresence mode="wait">
          <motion.div
            key={filter.sports.join(",")}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          >
            <RecentBlock
              key={filter.sports.join(",")}
              recent={recent}
              combos={recentCombos}
              sports={filter.sports}
              settled={data.filtered.bets}
              sport={sportName}
            />
            <PositionsBlock
              key={`open-${filter.sports.join(",")}`}
              positions={positions}
              combos={openCombos}
              sport={sportName}
              total={Math.max(
                data.bettor.openCount ?? 0,
                data.positions.length,
              )}
            />
            <SportsBlock
              s={data.everything}
              activeSports={filter.sports}
              onPick={(sport) => setParams({ s: sport })}
            />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/** Coming from a sport (Discover, a game): that sport next to all their sports, as before. */
function CompareCard({
  a,
  b,
  title,
  sub,
  timeframe,
}: {
  a: BettorStats;
  b: BettorStats;
  title: string;
  sub: string;
  timeframe: string;
}) {
  return (
    <>
      {a.bets === b.bets && b.bets > 0 && (
        <div className="mt-3 rounded-2xl bg-surface-2 px-4 py-3 text-[14px] text-ink-2">
          Every bet they placed{" "}
          {timeframe === "7d"
            ? "in the last 7 days "
            : timeframe === "30d"
              ? "in the last 30 days "
              : ""}
          is in {title}, so both columns are the same.
        </div>
      )}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="mt-3 overflow-hidden rounded-[28px] bg-surface"
      >
        <div className="grid grid-cols-2 text-[13px] font-semibold">
          <div className="bg-brand px-4 pt-4 pb-3 text-white">
            <span className="block truncate">{title}</span>
            <div className="mt-1 truncate text-[12px] font-medium text-white/90">
              {sub}
            </div>
          </div>
          <div className="bg-surface-2 px-4 pt-4 pb-3 text-ink">
            All sports
            <div className="mt-1 text-[12px] font-medium text-ink-3">
              Everything they bet on
            </div>
          </div>
        </div>
        <CompareRow
          label="ROI"
          a={a.roi}
          b={b.roi}
          fmt={(n) => formatPct(n)}
          colored
        />
        <CompareRow
          label="Win rate"
          a={a.winRate}
          b={b.winRate}
          fmt={(n) => `${n.toFixed(0)}%`}
        />
        <CompareRow
          label="Profit"
          a={a.profit}
          b={b.profit}
          fmt={(n) => formatUsd(n)}
          colored
          money
        />
        <CompareRow
          label="Bets"
          a={a.bets}
          b={b.bets}
          fmt={(n) => Math.round(n).toLocaleString("en-US")}
          neutral
          last
        />
      </motion.div>
      <StakedLine s={a} />
    </>
  );
}

function CompareRow({
  label,
  a,
  b,
  fmt,
  colored,
  neutral,
  last,
  money,
}: {
  label: string;
  a: number;
  b: number;
  fmt: (n: number) => string;
  colored?: boolean;
  neutral?: boolean;
  last?: boolean;
  money?: boolean;
}) {
  // Compare what's shown, not raw floats: the same bets summed in a different order can differ by a hair.
  const same = fmt(a) === fmt(b);
  const better = !neutral && !same && a > b;
  const tone = (n: number) =>
    colored ? (n >= 0 ? "text-win" : "text-loss") : "text-ink";
  return (
    <div className={clsx("grid grid-cols-2", !last && "border-b border-line")}>
      <div className="px-4 py-3">
        <div className="text-[12px] font-medium text-ink-3">{label}</div>
        <div
          className={clsx(
            "num flex items-center gap-1.5 text-[20px] font-semibold",
            tone(a),
          )}
        >
          <span className={money ? "money" : undefined}>{fmt(a)}</span>
          {better && (
            <span className="rounded-full bg-lime px-1.5 text-[10px] font-bold text-on-lime">
              BETTER
            </span>
          )}
        </div>
      </div>
      <div className="bg-surface-2/50 px-4 py-3">
        <div className="text-[12px] font-medium text-ink-3">{label}</div>
        <div className={clsx("num text-[20px] font-semibold", tone(b))}>
          <span className={money ? "money" : undefined}>{fmt(b)}</span>
        </div>
      </div>
    </div>
  );
}

function HeroStats({ s }: { s: BettorStats }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="mt-3"
    >
      <div className="grid grid-cols-4 gap-1.5">
        <Mini
          label="ROI"
          value={formatPct(s.roi)}
          tone={s.roi >= 0 ? "win" : "loss"}
        />
        <Mini
          label="Profit"
          value={<span className="money">{formatUsd(s.profit)}</span>}
          tone={s.profit >= 0 ? "win" : "loss"}
        />
        <Mini label="Won" value={`${s.winRate.toFixed(0)}%`} />
        <Mini label="Bets" value={s.bets.toLocaleString("en-US")} />
      </div>
      <StakedLine s={s} />
    </motion.div>
  );
}

function StakedLine({ s }: { s: BettorStats }) {
  return (
    <div className="mt-1.5 px-1 text-[12px] text-ink-3">
      <span className="money">{formatUsd(s.staked)}</span> staked on settled
      bets
      {s.combos.bets > 0 && (
        <>
          {" "}
          · {s.combos.bets.toLocaleString("en-US")}{" "}
          {s.combos.bets === 1 ? "is a combo" : "are combos"} ({s.combos.wins}{" "}
          won,{" "}
          <span
            className={clsx(
              "money font-semibold",
              s.combos.profit >= 0 ? "text-win" : "text-loss",
            )}
          >
            {s.combos.profit >= 0 ? "+" : "−"}
            {formatUsd(Math.abs(s.combos.profit))}
          </span>
          )
        </>
      )}
    </div>
  );
}

function Mini({
  label,
  value,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  tone?: "win" | "loss";
}) {
  return (
    <div className="min-w-0 rounded-2xl bg-surface px-2.5 py-2.5">
      <div
        className={clsx(
          "num truncate text-[17px] font-semibold",
          tone === "win" && "text-win",
          tone === "loss" && "text-loss",
        )}
      >
        {value}
      </div>
      <div className="text-[12px] font-medium text-ink-3">{label}</div>
    </div>
  );
}

function Block({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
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

function SportsBlock({
  s: all,
  activeSports,
  onPick,
}: {
  s: BettorStats;
  activeSports: string[];
  onPick: (sport: string) => void;
}) {
  // Only the sports the app covers: the others have no games or results to open.
  const s = {
    ...all,
    sports: all.sports.filter((x) => COVERED_SPORTS.has(x.sport)),
  };
  if (!s.sports.length)
    return (
      <Block title="Sports they bet on">
        <EmptyCard text="No settled bets in this period." />
      </Block>
    );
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
            className={clsx(
              "press flex w-full items-center gap-3 rounded-[22px] p-3 text-left",
              activeSports.includes(x.sport as never)
                ? "bg-brand-soft ring-2 ring-brand-ink"
                : "bg-surface",
            )}
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-surface-2">
              <SportIcon sport={x.sport} size={22} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[16px] font-semibold">
                  {sportLabel(x.sport)}
                </span>
                <span
                  className={clsx(
                    "num text-[16px] font-semibold",
                    x.roi >= 0 ? "text-win" : "text-loss",
                  )}
                >
                  {formatPct(x.roi)}
                </span>
              </span>
              <span className="mt-1.5 flex items-center gap-2">
                <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                  <motion.span
                    initial={{ width: 0 }}
                    animate={{ width: `${(Math.abs(x.roi) / maxAbs) * 100}%` }}
                    transition={{
                      duration: 0.8,
                      delay: 0.1 + i * 0.04,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className={clsx(
                      "absolute inset-y-0 left-0 rounded-full",
                      x.roi >= 0 ? "bg-win" : "bg-loss",
                    )}
                  />
                </span>
                <span className="num shrink-0 text-[12px] text-ink-3">
                  {x.bets} bets · {Math.round(x.share * 100)}% ·{" "}
                  <span className="money">{formatUsd(x.profit)}</span>
                </span>
              </span>
            </span>
          </motion.button>
        ))}
      </div>
    </Block>
  );
}

function PositionsBlock({
  positions,
  combos,
  sport,
  total,
}: {
  positions: Data["positions"];
  combos: Combo[];
  sport: string | null;
  total: number;
}) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const what = sport ? `${sport.toLowerCase()} ` : "";
  // Single bets and combos in one list, biggest stake first.
  const items = [
    ...positions.map((p) => ({
      id: p.id,
      cost: p.cost,
      single: p,
      combo: null,
    })),
    ...combos.map((c) => ({ id: c.id, cost: c.cost, single: null, combo: c })),
  ].sort((a, b) => b.cost - a.cost);
  const list = all ? items : items.slice(0, 8);
  const staked = items.reduce((t, p) => t + p.cost, 0);
  // Up to 60 single bets are loaded; past that there are more than we list.
  const shownCount = sport
    ? positions.length >= 60
      ? `${items.length}+`
      : String(items.length)
    : String(total + combos.length);
  const now = useNow(60_000);
  const next =
    now === null
      ? undefined
      : [
          ...positions.map((p) => p.gameStartAt),
          ...combos.map((c) => c.nextStartAt),
        ]
          .filter((t): t is string => !!t && Date.parse(t) > now - 4 * 3600_000)
          .sort()[0];
  if (!items.length)
    return (
      <section className="mt-8 rounded-[22px] bg-surface p-4">
        <div className="title text-[18px]">
          {sport ? `Open ${what}bets` : "Open bets"}
        </div>
        <div className="mt-0.5 text-[14px] text-ink-3">None right now.</div>
      </section>
    );
  return (
    <section className="mt-8 overflow-hidden rounded-[22px] bg-surface">
      <button
        onClick={() => (haptic(), setOpen(!open))}
        aria-expanded={open}
        className="press flex w-full items-center gap-3 p-4 text-left active:bg-surface-2"
      >
        <span className="min-w-0 flex-1">
          <span className="title block text-[18px]">
            {sport ? `Open ${what}bets` : "Open bets"}
          </span>
          <span className="mt-0.5 block text-[14px] text-ink-3">
            {shownCount} {shownCount === "1" ? "bet" : "bets"} ·{" "}
            <span className="money">{formatUsd(staked)}</span> staked
            {next
              ? gameTime(next) === "Live now"
                ? " · one live now"
                : ` · next ${gameTime(next)}`
              : ""}
          </span>
        </span>
        <span className="shrink-0 text-[14px] font-semibold text-brand-ink">
          {open ? "Hide" : "Show"}
        </span>
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={clsx(
            "shrink-0 text-brand-ink transition-transform duration-200",
            open && "rotate-180",
          )}
          aria-hidden
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            {list.map(({ id, single: p, combo: c }) =>
              c ? (
                <div
                  key={id}
                  className="flex items-start gap-3 border-t border-line px-4 py-3"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] leading-snug font-semibold">
                      {comboTitle(c)}{" "}
                      {c.shares > 0 && (
                        <span className="num font-medium text-ink-3">
                          @ {formatOdds(c.cost / c.shares)}
                        </span>
                      )}
                    </span>
                    <ComboPicks legs={c.legs} />
                    <span className="mt-1 block text-[13px] leading-snug text-ink-3">
                      {c.against
                        ? "Wins if any one pick loses"
                        : "Pays only if every pick wins"}
                      {c.nextStartAt
                        ? ` · next pick ${gameTime(c.nextStartAt)}`
                        : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="num money block text-[16px] font-semibold">
                      {formatUsd(c.cost)}
                    </span>
                    <span className="num block text-[12px] text-ink-3">
                      returns{" "}
                      <span className="money">{formatUsd(c.shares)}</span>
                    </span>
                  </span>
                </div>
              ) : p ? (
                <div
                  key={id}
                  className="flex items-start gap-3 border-t border-line px-4 py-3"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] leading-snug font-semibold [overflow-wrap:anywhere]">
                      {p.bet.selection}{" "}
                      <span className="num font-medium text-ink-3">
                        @ {formatOdds(p.avgPrice)}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[13px] leading-snug text-ink-3 [overflow-wrap:anywhere]">
                      {p.bet.event || leagueLabel(p.league)} · {p.bet.market}
                      {p.gameStartAt ? ` · ${gameTime(p.gameStartAt)}` : ""}
                    </span>
                  </span>
                  {/* Like a bet slip: what they staked and what it returns if it wins. */}
                  <span className="shrink-0 text-right">
                    <span className="num money block text-[16px] font-semibold">
                      {formatUsd(p.cost)}
                    </span>
                    <span className="num block text-[12px] text-ink-3">
                      returns <span className="money">{formatUsd(p.size)}</span>
                    </span>
                  </span>
                </div>
              ) : null,
            )}
            {items.length > 8 && (
              <button
                onClick={() => setAll(!all)}
                className="press min-h-12 w-full border-t border-line text-[14px] font-semibold text-brand-ink"
              >
                {all ? "Show fewer" : `Show all ${items.length}`}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

/** "Real Ávila vs Real Madrid" → ["Real Ávila", "Real Madrid"] */
const teamsOf = (event: string) =>
  event
    .split(/\s+(?:vs\.?|v|@)\s+/i)
    .map((t) => t.trim())
    .filter((t) => t && event.length > t.length);

function tally(keys: string[]) {
  const m = new Map<string, number>();
  for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  });

interface RecentItem {
  id: string;
  at: string;
  pnl: number;
  cost: number;
  /** league codes and names, teams: what the league and team chips match on */
  leagues: [string, string][];
  teams: string[];
  single: Data["recent"][number] | null;
  combo: Combo | null;
}

function RecentBlock({
  recent,
  combos,
  sports,
  settled,
  sport,
}: {
  recent: Data["recent"];
  combos: Combo[];
  sports: string[];
  settled: number;
  sport: string | null;
}) {
  const [league, setLeague] = useState<string | null>(null);
  const [team, setTeam] = useState<string | null>(null);
  const [count, setCount] = useState(10);
  // Single bets and combos, latest first. A combo's chips come from its picks in the chosen sport.
  const items = useMemo<RecentItem[]>(() => {
    const inSport = (sp: string) => !sports.length || sports.includes(sp);
    return [
      ...recent.map((r) => ({
        id: r.id,
        at: r.settledAt,
        pnl: r.pnl,
        cost: r.cost,
        leagues: [[r.league, r.leagueName]] as [string, string][],
        teams: teamsOf(r.bet.event),
        single: r,
        combo: null,
      })),
      ...combos.map((c) => {
        const legs = c.legs.filter((l) => inSport(l.sp));
        return {
          id: c.id,
          at: c.settledAt ?? c.entryAt,
          pnl: c.pnl,
          cost: c.cost,
          leagues: [...new Map(legs.map((l) => [l.lg, l.lgName])).entries()],
          teams: [...new Set(legs.flatMap((l) => teamsOf(l.ev)))],
          single: null,
          combo: c,
        };
      }),
    ].sort((a, b) => b.at.localeCompare(a.at));
  }, [recent, combos, sports]);
  const leagues = useMemo(
    () => tally(items.flatMap((r) => r.leagues.map(([code]) => code))),
    [items],
  );
  const nameOf = useMemo(
    () => new Map(items.flatMap((r) => r.leagues)),
    [items],
  );
  const inLeague = useMemo(
    () =>
      league
        ? items.filter((r) => r.leagues.some(([code]) => code === league))
        : items,
    [items, league],
  );
  const teams = useMemo(
    () => tally(inLeague.flatMap((r) => r.teams)).slice(0, 15),
    [inLeague],
  );
  const shown = useMemo(
    () => (team ? inLeague.filter((r) => r.teams.includes(team)) : inLeague),
    [inLeague, team],
  );
  const what = sport ? `${sport.toLowerCase()} ` : "";
  const title = sport ? `Recent ${what}results` : "Recent results";

  if (!items.length)
    return (
      <Block title={title}>
        <EmptyCard
          text={
            settled > 0
              ? `Their latest settled ${what}bets are still being read from Polymarket. They'll show here after their next update.`
              : `No settled ${what}bets to show.`
          }
        />
      </Block>
    );

  const won = shown.filter((r) => r.pnl > 0).length;
  const net = shown.reduce((t, r) => t + r.pnl, 0);
  const pick = (fn: () => void) => {
    haptic();
    fn();
    setCount(10);
  };
  return (
    <Block title={title} hint={`last ${items.length}`}>
      {leagues.length > 1 && (
        <div
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6"
          role="group"
          aria-label="League"
        >
          <FilterChip
            on={!league}
            onClick={() => pick(() => (setLeague(null), setTeam(null)))}
          >
            All leagues
          </FilterChip>
          {leagues.map(([code, n]) => (
            <FilterChip
              key={code}
              on={league === code}
              onClick={() =>
                pick(
                  () => (
                    setLeague(league === code ? null : code),
                    setTeam(null)
                  ),
                )
              }
            >
              {nameOf.get(code) ?? leagueLabel(code)}{" "}
              <span
                className={clsx(
                  "num",
                  league === code ? "text-bg/70" : "text-ink-3",
                )}
              >
                {n}
              </span>
            </FilterChip>
          ))}
        </div>
      )}
      {teams.length > 1 && (
        <div
          className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6"
          role="group"
          aria-label="Team"
        >
          <FilterChip
            small
            on={!team}
            onClick={() => pick(() => setTeam(null))}
          >
            All teams
          </FilterChip>
          {teams.map(([name, n]) => (
            <FilterChip
              small
              key={name}
              on={team === name}
              onClick={() => pick(() => setTeam(team === name ? null : name))}
            >
              {name}{" "}
              <span
                className={clsx(
                  "num",
                  team === name ? "text-bg/70" : "text-ink-3",
                )}
              >
                {n}
              </span>
            </FilterChip>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-baseline gap-x-2 px-1 text-[15px]">
        <span className="font-semibold">
          {won} won · {shown.length - won} lost
        </span>
        <span
          className={clsx(
            "num font-semibold",
            net >= 0 ? "text-win" : "text-loss",
          )}
        >
          {net >= 0 ? "+" : "−"}
          <span className="money">{formatUsd(Math.abs(net))}</span>
        </span>
        <span className="text-[13px] text-ink-3">in these {shown.length}</span>
      </div>

      <div className="mt-2 overflow-hidden rounded-[22px] bg-surface">
        {shown.slice(0, count).map(({ single: s, combo: c, ...r }, i) => (
          <div
            key={r.id}
            className={clsx(
              "flex items-start gap-3 px-4 py-3",
              i > 0 && "border-t border-line",
            )}
          >
            <span
              className={clsx(
                "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-bold",
                r.pnl > 0 ? "bg-win-soft text-win" : "bg-loss-soft text-loss",
              )}
              aria-label={r.pnl > 0 ? "Won" : "Lost"}
            >
              {r.pnl > 0 ? "W" : "L"}
            </span>
            {c ? (
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] leading-snug font-semibold">
                  {comboTitle(c)}
                </span>
                <ComboPicks legs={c.legs} />
                <span className="mt-1 block text-[13px] leading-snug text-ink-3">
                  {c.against ? "Wins if any one pick loses · " : ""}
                  {shortDate(r.at)}
                </span>
              </span>
            ) : s ? (
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] leading-snug font-semibold [overflow-wrap:anywhere]">
                  {s.bet.selection}
                </span>
                <span className="mt-0.5 block text-[13px] leading-snug text-ink-3 [overflow-wrap:anywhere]">
                  {s.bet.event || s.leagueName} · {s.bet.market} ·{" "}
                  {shortDate(s.settledAt)}
                </span>
              </span>
            ) : null}
            <span className="shrink-0 text-right">
              <span
                className={clsx(
                  "num block text-[16px] font-semibold",
                  r.pnl > 0 ? "text-win" : "text-loss",
                )}
              >
                {r.pnl > 0 ? "+" : "−"}
                <span className="money">{formatUsd(Math.abs(r.pnl))}</span>
              </span>
              <span className="num block text-[12px] text-ink-3">
                on <span className="money">{formatUsd(r.cost)}</span>
              </span>
            </span>
          </div>
        ))}
      </div>
      {shown.length > count && (
        <button
          onClick={() => setCount(count + 10)}
          className="press mt-2 min-h-11 w-full py-3 text-[14px] font-semibold text-brand-ink"
        >
          Show more ({shown.length - count} left)
        </button>
      )}
    </Block>
  );
}

/** "Combo · 3 picks", or "Bets a 3-pick combo fails" for a bet that at least one pick loses. */
function comboTitle(c: Combo) {
  return c.against
    ? `Bets a ${c.legs.length}-pick combo fails`
    : `Combo · ${c.legs.length} picks`;
}

/** A combo's picks, one per line, each marked won, lost or still to play. */
function ComboPicks({ legs, max = 4 }: { legs: Combo["legs"]; max?: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? legs : legs.slice(0, max);
  return (
    <span className="mt-1 block">
      {shown.map((l, i) => (
        <span
          key={i}
          className="flex items-baseline gap-1.5 py-px text-[13px] leading-snug"
        >
          <span
            className={clsx(
              "w-3 shrink-0 text-center font-bold",
              l.st === "w"
                ? "text-win"
                : l.st === "l"
                  ? "text-loss"
                  : "text-ink-3",
            )}
            aria-label={
              l.st === "w"
                ? "won"
                : l.st === "l"
                  ? "lost"
                  : l.st === "v"
                    ? "void"
                    : "to play"
            }
          >
            {l.st === "w" ? "✓" : l.st === "l" ? "✕" : l.st === "v" ? "–" : "•"}
          </span>
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <span className="font-semibold text-ink-2">{l.sel}</span>
            <span className="text-ink-3"> · {l.ev || l.lgName}</span>
          </span>
        </span>
      ))}
      {legs.length > max && (
        <button
          onClick={() => (haptic(), setAll(!all))}
          className="press -my-1 py-1 pl-[18px] text-[13px] font-semibold text-brand-ink"
        >
          {all
            ? "Fewer picks"
            : `+${legs.length - max} more ${legs.length - max === 1 ? "pick" : "picks"}`}
        </button>
      )}
    </span>
  );
}

function FilterChip({
  on,
  onClick,
  small,
  children,
}: {
  on: boolean;
  onClick: () => void;
  small?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      aria-pressed={on}
      onClick={onClick}
      className={clsx(
        "press flex shrink-0 items-center gap-1.5 rounded-full font-semibold whitespace-nowrap",
        small ? "h-9 px-3.5 text-[14px]" : "h-10 px-4 text-[15px]",
        on ? "bg-ink text-bg" : "bg-surface text-ink",
      )}
    >
      {children}
    </button>
  );
}

function gameTime(iso: string) {
  const d = new Date(iso);
  const diff = d.getTime() - Date.now();
  if (diff < 0 && diff > -4 * 3600_000) return "Live now";
  if (diff > 0 && diff < 24 * 3600_000)
    return `in ${Math.max(1, Math.round(diff / 3600_000))}h`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function EmptyCard({ text }: { text: string }) {
  return (
    <div className="rounded-[22px] bg-surface p-5 text-[15px] text-ink-3">
      {text}
    </div>
  );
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
      <button
        onClick={share}
        aria-label={`Share ${name}'s profile`}
        className="press flex h-11 w-11 items-center justify-center rounded-full bg-surface"
      >
        <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
          <path
            d="M10 13V3M10 3 6.5 6.5M10 3l3.5 3.5M4 11v4.5A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5V11"
            stroke="currentColor"
            strokeWidth="1.8"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <div
        role="status"
        aria-live="polite"
        className="absolute top-full right-0 z-30 mt-2"
      >
        {note && (
          <div className="w-max max-w-[260px] rounded-2xl bg-ink px-3.5 py-2 text-[13px] font-semibold text-bg shadow-lg">
            {note}
          </div>
        )}
      </div>
    </div>
  );
}

function ErrorState({
  message,
  onRetry,
  retryable = true,
}: {
  message: string;
  onRetry: () => void;
  retryable?: boolean;
}) {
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
