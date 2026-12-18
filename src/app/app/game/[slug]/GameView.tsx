"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import clsx from "clsx";
import { useApi } from "@/lib/client/api";
import { useNow } from "@/lib/client/useNow";
import { haptic } from "@/lib/client/feel";
import { Avatar } from "@/components/ui/Avatar";
import { LoadError } from "@/components/ui/LoadError";
import { Delayed, SlowHint } from "@/components/ui/Delayed";
import { ButtonLink } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Segmented } from "@/components/ui/Segmented";
import { useIsSaved, toggleSaved } from "@/lib/client/saved";
import { BookmarkIcon, LeagueLogo, LiveDot, TeamLogo, countdown, dayLabel, isLive, kickoff } from "@/components/app/games/parts";
import { type GameBettor, type GameCombo, type GameDetail, type GameLine, type GameRecord, type GameTeam, type Side } from "@/lib/games";
import { formatPct, formatUsd } from "@/lib/filters";
import { sportLabel } from "@/lib/sports";

/** Team colours are often near-white or neon: mix them toward ink so white text always reads on them. */
const deep = (c: string | null, fallback: string) => `color-mix(in oklab, ${c ?? fallback} 62%, #10173a)`;

export function GameView({ slug }: { slug: string }) {
  const router = useRouter();
  const { data: g, error, retryable, reload } = useApi<GameDetail>(`/api/games/${slug}`, 45_000);
  const now = useNow(30_000);
  const back = () => (history.length > 1 ? router.back() : router.push("/app"));

  if (error && !g)
    return (
      <div className="pt-2">
        <BackButton onClick={back} light={false} />
        <div className="mt-6">
          {retryable ? (
            <LoadError message={error} onRetry={reload} />
          ) : (
            <div role="alert" className="rounded-[28px] bg-surface p-8 text-center">
              <div className="title text-[22px]">This game isn&apos;t on Polymarket anymore</div>
              <p className="mx-auto mt-2 max-w-[320px] text-[16px] text-ink-2">It may have finished, or the link is from an old share. Pick a game from today&apos;s list.</p>
              <ButtonLink href="/app" size="lg" className="mt-6">
                See today&apos;s games
              </ButtonLink>
            </div>
          )}
        </div>
      </div>
    );

  if (!g)
    return (
      <div className="pt-2">
        <Delayed>
          <div className="animate-pulse" aria-hidden>
            <div className="h-[300px] rounded-[32px] bg-surface" />
            <div className="mt-3 h-[180px] rounded-[28px] bg-surface" />
            <div className="mt-3 h-[96px] rounded-[28px] bg-surface" />
          </div>
          <SlowHint ms={2500} text="Checking who's on this game…" />
        </Delayed>
      </div>
    );

  const live = isLive(g, now);
  const sport = sportLabel(g.sport);
  return (
    <div className="pt-2">
      <Hero g={g} live={live} now={now} onBack={back} />
      <SmartMoney g={g} live={live} />
      {g.bettors.length > 0 && <WhoIsOn g={g} sport={sport} />}
      <p className="mt-8 px-2 text-center text-[13px] text-ink-3">
        Bets are read from Polymarket and update every minute. Top bettors are everyone on Polymarket&apos;s sports leaderboards (the top 1,000 by profit all time, this month or this week). Records are their settled {sport.toLowerCase()} bets only. Past results don&apos;t promise future ones. This isn&apos;t betting advice.
      </p>
    </div>
  );
}

function BackButton({ onClick, light = true }: { onClick: () => void; light?: boolean }) {
  return (
    <button onClick={onClick} aria-label="Back" className={clsx("press flex h-11 w-11 items-center justify-center rounded-full", light ? "bg-white/15 text-white" : "bg-surface text-ink")}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M15 5l-7 7 7 7" />
      </svg>
    </button>
  );
}

function Hero({ g, live, now, onBack }: { g: GameDetail; live: boolean; now: number | null; onBack: () => void }) {
  const [note, setNote] = useState<string | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saved = useIsSaved(g.slug);
  const title = `${g.teams[0].short} vs ${g.teams[1].short}`;
  const flash = (text: string) => {
    setNote(text);
    clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote(null), 2600);
  };
  const save = () => {
    const on = toggleSaved(g);
    haptic(on ? "success" : "tap");
    flash(on ? "Saved. Find it in the Saved tab." : "Removed from Saved");
  };
  const share = async () => {
    const url = location.origin + location.pathname;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${title}: who the top bettors are on`, url });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      flash("Link copied");
    } catch {
      flash("Couldn't copy the link. Copy it from the address bar.");
    }
  };
  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="relative overflow-hidden rounded-[28px] p-3 pb-4 text-white"
      style={{ background: `linear-gradient(100deg, ${deep(g.teams[0].color, "#1652f0")} 0 50%, ${deep(g.teams[1].color, "#10173a")} 50% 100%)` }}
    >
      <div className="flex items-center justify-between">
        <BackButton onClick={onBack} />
        <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-[13px] font-semibold">
          <LeagueLogo src={g.leagueLogo} size={16} />
          {g.leagueName}
        </span>
        <div className="relative flex gap-2">
          <button onClick={save} aria-pressed={saved} aria-label={saved ? `Remove ${title} from Saved` : `Save ${title}`} className={clsx("press flex h-11 w-11 items-center justify-center rounded-full transition-colors", saved ? "bg-white text-brand" : "bg-white/15")}>
            <BookmarkIcon on={saved} />
          </button>
          <button onClick={share} aria-label={`Share ${title}`} className="press flex h-11 w-11 items-center justify-center rounded-full bg-white/15">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
            </svg>
          </button>
          {note && (
            <span role="status" className="absolute top-12 right-0 z-10 w-max max-w-[220px] rounded-2xl bg-ink px-3 py-2 text-[13px] font-medium text-bg">
              {note}
            </span>
          )}
        </div>
      </div>

      <h1 className="sr-only">{title}</h1>
      <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-start gap-2">
        <HeroTeam team={g.teams[0]} odds={g.odds.a} />
        <div className="flex flex-col items-center pt-3 text-center">
          {live ? (
            <span className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[13px] font-bold text-loss">
              <LiveDot />
              Live
            </span>
          ) : (
            <>
              <span className="num text-[19px] font-semibold">{kickoff(g.startTime)}</span>
              {now !== null && <span className="mt-0.5 text-[13px] text-white/75">{dayLabel(g.startTime, now)}</span>}
              {now !== null && <span className="mt-2 rounded-full bg-lime px-2.5 py-0.5 text-[12px] font-bold text-on-lime">{countdown(g.startTime, now)}</span>}
            </>
          )}
        </div>
        <HeroTeam team={g.teams[1]} odds={g.odds.b} />
      </div>
    </motion.section>
  );
}

function HeroTeam({ team, odds }: { team: GameTeam; odds: number | null }) {
  return (
    <div className="flex min-w-0 flex-col items-center text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white shadow-[0_10px_24px_-12px_rgba(0,0,0,.5)]">
        <TeamLogo team={team} size={38} />
      </span>
      <span className="title mt-2 w-full text-[16px] leading-tight [overflow-wrap:anywhere]">{team.short}</span>
      {odds !== null && (
        <span className="mt-1 text-[13px] text-white/75">
          Odds <span className="num font-semibold text-white">{decimal(odds)}</span>
        </span>
      )}
    </div>
  );
}

const sideColor = (g: GameDetail, s: Side) => (s === "draw" ? "var(--surface-3)" : (g.teams[s === "a" ? 0 : 1].color ?? (s === "a" ? "var(--brand)" : "var(--ink)")));

function SmartMoney({ g, live }: { g: GameDetail; live: boolean }) {
  const [all, setAll] = useState(false);
  const n = g.bettors.length;
  if (n === 0)
    return (
      <section className="mt-3 rounded-[24px] bg-surface p-5 text-center">
        <h2 className="title text-[20px]">No top bettors on this game yet</h2>
        <p className="mx-auto mt-1 max-w-[340px] text-[15px] text-ink-2">Most of them bet closer to the start, so check back later.</p>
        <ButtonLink href={`/app?sp=${g.sport}`} variant="soft" className="mt-4">
          See other games
        </ButtonLink>
      </section>
    );
  // The rows are single bets only: a combo is a bet on several games at once, not on this market alone.
  const total = g.bettors.reduce((t, b) => t + b.bets.reduce((s, x) => s + money(x), 0), 0);
  // Each question has two sides (Over 2.5 / Under 2.5). Show the side most of the money is on, against the other.
  const groups = new Map<string, GameLine[]>();
  for (const l of g.lines) groups.set(l.group, [...(groups.get(l.group) ?? []), l]);
  // In a live game, a market priced at 99¢+ (or 1¢-) is already decided: nothing left to learn from it.
  const decided = (ls: GameLine[]) => live && ls.some((l) => l.price !== null && (l.price >= 0.99 || l.price <= 0.01));
  const rows = [...groups.values()]
    .map((ls) => ls.slice().sort((x, y) => y.stake - x.stake))
    .filter((ls) => ls.reduce((t, l) => t + l.stake, 0) >= 25); // a market with a few dollars on it says nothing
  const open = rows.filter((ls) => !decided(ls));
  const hidden = rows.length - open.length;
  const picks = open.map((ls) => ({ lead: ls[0], other: ls[1] ?? null, money: ls.reduce((t, l) => t + l.stake, 0) })).sort((x, y) => y.money - x.money);
  const list = all ? picks.slice(0, 15) : picks.slice(0, 4);
  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: 0.05 }} className="mt-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 className="title text-[20px]">Where the money is</h2>
        <span className="num shrink-0 text-[14px] text-ink-3">
          {n} top {n === 1 ? "bettor" : "bettors"} · <span className="money">{formatUsd(total)}</span>
        </span>
      </div>
      <ul className="mt-2 overflow-hidden rounded-[24px] bg-surface">
        {list.length === 0 && <li className="px-4 py-4 text-[15px] text-ink-2">Every market they&apos;re on is already decided.</li>}
        {list.map(({ lead: l, other }, i) => (
          <li key={l.group} className={clsx("relative", i > 0 && "border-t border-line")}>
            {/* The row fills like a poll bar: how much of the money on this question is on this side. */}
            <motion.span
              aria-hidden
              initial={{ width: 0 }}
              animate={{ width: `${Math.round(l.share * 100)}%` }}
              transition={{ duration: 0.6, delay: 0.1 + i * 0.05, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-y-0 left-0 bg-brand-soft/70"
            />
            <div className="relative px-4 py-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-[16px] leading-snug font-semibold text-ink [overflow-wrap:anywhere]">
                  {l.selection}
                  {l.price !== null && <span className="num ml-1.5 font-medium text-ink-3">@ {decimal(l.price)}</span>}
                </span>
                <span className="money num shrink-0 text-[16px] font-semibold text-ink">{formatUsd(l.stake)}</span>
              </div>
              <div className="mt-0.5 text-[13px] text-ink-2">
                <span className="font-semibold text-brand-ink">{Math.round(l.share * 100)}%</span> of this market&apos;s money · {l.bettors} {l.bettors === 1 ? "bettor" : "bettors"}
              </div>
              <div className="text-[12px] leading-snug text-ink-3 [overflow-wrap:anywhere]">
                {l.selection.startsWith(l.market) ? "" : `${l.market} · `}
                {other ? `vs ${Math.round(other.share * 100)}% (${other.bettors} ${other.bettors === 1 ? "bettor" : "bettors"}) on ${other.selection}` : "nobody on the other side"}
              </div>
            </div>
          </li>
        ))}
        {picks.length > 4 && (
          <li className="border-t border-line">
            <button onClick={() => (haptic(), setAll(!all))} className="press min-h-11 w-full text-[14px] font-semibold text-brand-ink">
              {all ? "Show fewer" : `Show ${Math.min(picks.length, 15) - 4} more markets`}
            </button>
          </li>
        )}
      </ul>
      <p className="mt-2 px-1 text-[12px] text-ink-3">
        Each row is its own market, split between its two sides by top bettors&apos; dollars (so a few tiny bets can&apos;t tip it): the two sides add up to 100%, rows don&apos;t, since one bettor can be on several markets. Odds are the market&apos;s odds right now. Bets at odds of 1.03 or shorter (collecting on a result that&apos;s as good as settled) and bets under $5 aren&apos;t counted, and neither are combos (they need other games too): you&apos;ll find those under each bettor.
        {hidden > 0 && ` ${hidden} ${hidden === 1 ? "market that's" : "markets that are"} already decided ${hidden === 1 ? "is" : "are"} hidden.`}
      </p>
    </motion.section>
  );
}

/** Polymarket price (0–1) as bookmaker decimal odds: 1 ÷ price, so 94¢ → 1.06 and 50¢ → 2.00. */
function decimal(p: number) {
  if (p <= 0) return "–";
  const o = 1 / Math.min(p, 1);
  if (o >= 1000) return "1000+";
  return o >= 100 ? String(Math.round(o)) : o >= 10 ? o.toFixed(1) : o.toFixed(2);
}

const money = (b: { stake: number | null; value: number | null }) => b.stake ?? b.value ?? 0;

type Period = "7d" | "30d" | "all";
type Sort = "profit" | "roi" | "winRate" | "bets" | "stake";
type SideFilter = "any" | Side;

const PERIODS: { key: Period; label: string }[] = [
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "all", label: "All time" },
];
const SORTS: { key: Sort; label: string }[] = [
  { key: "profit", label: "Profit" },
  { key: "roi", label: "ROI" },
  { key: "winRate", label: "Win rate" },
  { key: "bets", label: "Most bets" },
  { key: "stake", label: "Biggest stake" },
];
interface Preset {
  label: string;
  min: number | null;
}
const ROI: Preset[] = [
  { label: "Any", min: null },
  { label: "Profitable", min: 0.0001 },
  { label: "5%+", min: 5 },
  { label: "10%+", min: 10 },
  { label: "20%+", min: 20 },
];
const WIN: Preset[] = [
  { label: "Any", min: null },
  { label: "50%+", min: 50 },
  { label: "55%+", min: 55 },
  { label: "60%+", min: 60 },
  { label: "70%+", min: 70 },
];
const PROFIT: Preset[] = [
  { label: "Any", min: null },
  { label: "$1K+", min: 1_000 },
  { label: "$10K+", min: 10_000 },
  { label: "$100K+", min: 100_000 },
  { label: "$1M+", min: 1_000_000 },
];
const BETS: Preset[] = [
  { label: "Any", min: null },
  { label: "10+", min: 10 },
  { label: "30+", min: 30 },
  { label: "100+", min: 100 },
  { label: "300+", min: 300 },
];

interface Filters {
  side: SideFilter;
  roi: number | null;
  winRate: number | null;
  profit: number | null;
  bets: number | null;
}
const NO_FILTERS: Filters = { side: "any", roi: null, winRate: null, profit: null, bets: null };

/** Settled bets needed before ROI or win rate ranks someone (same bar as the leaderboards). */
const MIN_RATIO_BETS = 30;

const winRate = (r: GameRecord) => (r.bets ? (100 * r.wins) / r.bets : 0);

function WhoIsOn({ g, sport }: { g: GameDetail; sport: string }) {
  const [period, setPeriod] = useState<Period>("all");
  const [sort, setSort] = useState<Sort>("profit");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [panel, setPanel] = useState(false);
  const active = (Object.keys(NO_FILTERS) as (keyof Filters)[]).filter((k) => filters[k] !== NO_FILTERS[k]).length;
  const needsRecord = filters.roi !== null || filters.winRate !== null || filters.profit !== null || filters.bets !== null;
  const list = useMemo(() => {
    const rec = (b: GameBettor) => b.records[period];
    const out = g.bettors.filter((b) => {
      if (filters.side !== "any" && b.side !== filters.side) return false;
      const r = rec(b);
      if (!r) return !needsRecord;
      if (filters.roi !== null && r.roi < filters.roi) return false;
      if (filters.winRate !== null && winRate(r) < filters.winRate) return false;
      if (filters.profit !== null && r.profit < filters.profit) return false;
      if (filters.bets !== null && r.bets < filters.bets) return false;
      return true;
    });
    const key = (b: GameBettor): number => {
      if (sort === "stake") return b.stake;
      const r = rec(b);
      if (!r) return -Infinity;
      return sort === "profit" ? r.profit : sort === "roi" ? r.roi : sort === "winRate" ? winRate(r) : r.bets;
    };
    // ROI and win rate mean little on a handful of bets: under MIN_RATIO_BETS settled bets ranks after everyone else.
    const enough = (b: GameBettor) => (sort === "roi" || sort === "winRate" ? ((rec(b)?.bets ?? 0) >= MIN_RATIO_BETS ? 1 : 0) : 1);
    return out.sort((x, y) => enough(y) - enough(x) || key(y) - key(x) || y.stake - x.stake);
  }, [g.bettors, period, sort, filters, needsRecord]);

  const sides: { key: SideFilter; label: string }[] = [
    { key: "any", label: "Anyone" },
    { key: "a", label: g.teams[0].short },
    ...(g.odds.draw !== null ? [{ key: "draw" as const, label: "Draw" }] : []),
    { key: "b", label: g.teams[1].short },
  ];
  const presetRow = (label: string, key: "roi" | "winRate" | "profit" | "bets", presets: Preset[]) => (
    <div>
      <div className="px-1 text-[13px] font-semibold text-ink-2">{label}</div>
      <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {presets.map((p) => (
          <Chip key={p.label} selected={filters[key] === p.min} onClick={() => setFilters({ ...filters, [key]: p.min })} className={clsx("h-9 px-3.5 text-[14px]", filters[key] !== p.min && "bg-surface-2!")}>
            {p.label}
          </Chip>
        ))}
      </div>
    </div>
  );
  const periodLong = PERIODS.find((p) => p.key === period)!.label.toLowerCase();

  return (
    <section className="mt-7">
      <h2 className="title px-1 text-[22px]">Who&apos;s on it</h2>
      <p className="mt-1 px-1 text-[14px] text-ink-3">Their {sport.toLowerCase()} record only, over the period you pick.</p>

      <Segmented<Period> value={period} options={PERIODS} onChange={setPeriod} className="mt-3 flex w-full" size="sm" />

      <div className="-mx-4 mt-3 flex items-center gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6" role="tablist" aria-label="Sort bettors">
        <button
          onClick={() => (haptic(), setPanel(!panel))}
          aria-expanded={panel}
          className={clsx("press flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-semibold", panel || active ? "bg-brand text-white" : "bg-surface text-ink")}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
          Filters{active > 0 && <span className="num">· {active}</span>}
        </button>
        {SORTS.map((x) => (
          <button
            key={x.key}
            role="tab"
            aria-selected={sort === x.key}
            onClick={() => (haptic(), setSort(x.key))}
            className={clsx("press h-9 shrink-0 rounded-full px-3.5 text-[14px] font-semibold whitespace-nowrap", sort === x.key ? "bg-ink text-bg" : "bg-surface text-ink")}
          >
            {x.label}
          </button>
        ))}
      </div>

      {panel && (
        <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="mt-3 space-y-4 rounded-[24px] bg-surface p-4">
          <div>
            <div className="px-1 text-[13px] font-semibold text-ink-2">Backing to win</div>
            <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
              {sides.map((x) => (
                <Chip key={x.key} selected={filters.side === x.key} onClick={() => setFilters({ ...filters, side: x.key })} className={clsx("h-9 px-3.5 text-[14px]", filters.side !== x.key && "bg-surface-2!")}>
                  {x.label}
                </Chip>
              ))}
            </div>
          </div>
          {presetRow(`ROI · ${periodLong}`, "roi", ROI)}
          {presetRow(`Win rate · ${periodLong}`, "winRate", WIN)}
          {presetRow(`Profit · ${periodLong}`, "profit", PROFIT)}
          {presetRow(`Settled bets · ${periodLong}`, "bets", BETS)}
          <div className="flex gap-2">
            <button onClick={() => (haptic(), setFilters(NO_FILTERS))} disabled={!active} className="press h-11 flex-1 rounded-full bg-surface-2 text-[15px] font-semibold text-ink disabled:opacity-40">
              Reset
            </button>
            <button onClick={() => (haptic(), setPanel(false))} className="press h-11 flex-1 rounded-full bg-ink text-[15px] font-semibold text-bg">
              Show {list.length}
            </button>
          </div>
        </motion.div>
      )}

      <p className="mt-3 px-1 text-[13px] text-ink-3">
        {list.length === g.bettors.length ? `All ${g.bettors.length}` : `${list.length} of ${g.bettors.length}`} top bettors on this game
        {(sort === "roi" || sort === "winRate") && ` · under ${MIN_RATIO_BETS} settled bets listed last`}
      </p>

      {list.length === 0 ? (
        <div className="mt-2 rounded-[24px] bg-surface p-6 text-center">
          <div className="title text-[18px]">No one matches these filters</div>
          <p className="mx-auto mt-1 max-w-[300px] text-[15px] text-ink-2">Try a longer period or looser filters.</p>
          <button onClick={() => (haptic(), setFilters(NO_FILTERS))} className="press mt-4 h-11 rounded-full bg-brand px-5 text-[15px] font-semibold text-white">
            Clear filters
          </button>
        </div>
      ) : (
        <ul className="mt-2 space-y-2">
          {list.map((b) => (
            <BettorRow
              key={b.address}
              g={g}
              b={b}
              sport={sport}
              period={period}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function BettorRow({ g, b, sport, period }: { g: GameDetail; b: GameBettor; sport: string; period: Period }) {
  const [all, setAll] = useState(false);
  // Single bets and combos with a pick on this game, biggest first.
  const items = [...b.bets.map((x) => ({ money: money(x), bet: x, combo: null })), ...(b.combos ?? []).map((c) => ({ money: c.stake, bet: null, combo: c }))].sort((x, y) => y.money - x.money);
  const shown = all ? items : items.slice(0, 3);
  const r = b.records[period];
  const total = b.stake || 1;
  return (
    <li className="rounded-[24px] bg-surface p-4">
      <Link href={`/app/bettor/${b.address}?s=${g.sport}${period === "30d" ? "" : `&tf=${period}`}`} className="press flex items-center gap-3">
        <Avatar address={b.address} src={b.profileImage} name={b.name} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate text-[16px] font-semibold text-ink">{b.name}</span>
            <span className="shrink-0 text-right">
              <span className="money num text-[16px] font-semibold text-ink">{formatUsd(b.stake)}</span>
              <span className="text-[12px] text-ink-3"> on it</span>
            </span>
          </div>
          <div className="text-[13px] leading-snug text-ink-3">
            {r ? (
              <>
                <span className={clsx("money font-semibold", r.profit >= 0 ? "text-win" : "text-loss")}>
                  {r.profit >= 0 ? "+" : ""}
                  {formatUsd(r.profit)}
                </span>{" "}
                · <span className="font-semibold text-ink-2">{formatPct(r.roi)}</span> ROI · <span className="font-semibold text-ink-2">{Math.round(winRate(r))}%</span> won · {r.bets.toLocaleString("en-US")} {r.bets === 1 ? "bet" : "bets"}
              </>
            ) : (
              <>
                No settled {sport.toLowerCase()} bets {period === "all" ? "yet" : `in the last ${period === "7d" ? "7" : "30"} days`}
              </>
            )}
          </div>
        </div>
      </Link>
      {/* Each line is its own bet (a single bet, or a combo with a pick here): its share of what they have on this game. */}
      <ul className="mt-3 divide-y divide-line border-t border-line">
        {shown.map(({ money: m, bet: x, combo: c }, i) => {
          const share = Math.round((100 * m) / total);
          if (c) return <ComboRow key={`c${i}`} g={g} c={c} share={share} />;
          if (!x) return null;
          return (
            <li key={i} className="relative">
              <span aria-hidden className="absolute inset-y-1 left-0 rounded-r-lg bg-brand-soft/60" style={{ width: `${Math.max(share, 2)}%` }} />
              <div className="relative flex items-start gap-2.5 py-2 pr-1">
                <span className="mt-[3px] flex w-[18px] shrink-0 justify-center">
                  {x.side && x.side !== "draw" ? (
                    <TeamLogo team={g.teams[x.side === "a" ? 0 : 1]} size={18} />
                  ) : (
                    <span className="mt-1 h-2.5 w-2.5 rounded-full" style={{ background: x.side ? sideColor(g, x.side) : "var(--ink-3)" }} />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] leading-snug font-semibold text-ink [overflow-wrap:anywhere]">{x.selection}</div>
                  <div className="text-[12px] text-ink-3">
                    {x.market}
                    {x.stake !== null && x.price !== null ? ` · @ ${decimal(x.price)}` : x.stake === null ? " · value now" : ""}
                  </div>
                </div>
                <div className="num shrink-0 text-right">
                  <span className="money block text-[15px] font-semibold text-ink">{formatUsd(money(x))}</span>
                  <span className="block text-[12px] font-semibold text-brand-ink">{share}%</span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {items.length > 3 && (
        <button onClick={() => (haptic(), setAll(!all))} className="press h-10 w-full border-t border-line text-[14px] font-semibold text-brand-ink">
          {all ? "Show fewer" : `Show all ${items.length} bets`}
        </button>
      )}
    </li>
  );
}

/**
 * A combo with a pick on this game: the pick(s) here, then the others folded into one line (tap to list them).
 * It only pays if every pick wins, so it's labeled, never mixed up with a single bet.
 */
function ComboRow({ g, c, share }: { g: GameDetail; c: GameCombo; share: number }) {
  const [open, setOpen] = useState(false);
  // Betting a combo fails backs no team, so no team logo for it.
  const side = c.against ? null : (c.here.find((h) => h.side)?.side ?? null);
  const picks = c.here.length + c.others.length;
  return (
    <li className="relative">
      <span aria-hidden className="absolute inset-y-1 left-0 rounded-r-lg bg-brand-soft/60" style={{ width: `${Math.max(share, 2)}%` }} />
      <button onClick={() => (haptic(), setOpen(!open))} aria-expanded={open} className="press relative flex w-full items-start gap-2.5 py-2 pr-1 text-left">
        <span className="mt-[3px] flex w-[18px] shrink-0 justify-center">
          {side && side !== "draw" ? <TeamLogo team={g.teams[side === "a" ? 0 : 1]} size={18} /> : <span className="mt-1 h-2.5 w-2.5 rounded-full" style={{ background: side ? sideColor(g, side) : "var(--ink-3)" }} />}
        </span>
        <div className="min-w-0 flex-1">
          {c.against ? (
            <>
              {/* Not a bet against this pick: a bet that the whole combo fails (any one pick losing is enough). */}
              <div className="text-[15px] leading-snug font-semibold text-ink">Bets this combo fails</div>
              <div className="text-[12px] text-ink-2 [overflow-wrap:anywhere]">
                {c.here.map((h) => h.selection).join(" + ")}
                {!open && c.others.length > 0 && <span className="text-ink-3"> + {c.others.map((o) => o.selection).join(", ")}</span>}
              </div>
              <div className="text-[12px] text-ink-3">
                <span className="font-semibold text-brand-ink">Combo</span> · {picks} picks{c.payout > 0 ? ` · @ ${decimal(c.stake / c.payout)}` : ""} · wins if any one pick loses
              </div>
            </>
          ) : (
            <>
              <div className="text-[15px] leading-snug font-semibold text-ink [overflow-wrap:anywhere]">{c.here.map((h) => h.selection).join(" + ")}</div>
              <div className="text-[12px] text-ink-3">
                <span className="font-semibold text-brand-ink">Combo</span> · {picks} picks{c.payout > 0 ? ` · @ ${decimal(c.stake / c.payout)}` : ""}
              </div>
              {!open && c.others.length > 0 && (
                <div className="truncate text-[12px] text-ink-3">
                  + {c.others.map((o) => o.selection).join(", ")}
                </div>
              )}
            </>
          )}
          {open && (
            <ul className="mt-1 space-y-0.5">
              {c.others.map((o, i) => (
                <li key={i} className="flex items-baseline gap-1.5 text-[12px] leading-snug">
                  <span className={clsx("w-3 shrink-0 text-center font-bold", o.status === "w" ? "text-win" : o.status === "l" ? "text-loss" : "text-ink-3")} aria-label={o.status === "w" ? "won" : o.status === "l" ? "lost" : o.status === "v" ? "void" : "to play"}>
                    {o.status === "w" ? "✓" : o.status === "l" ? "✕" : o.status === "v" ? "–" : "•"}
                  </span>
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="font-semibold text-ink-2">{o.selection}</span>
                    <span className="text-ink-3"> · {o.event}</span>
                  </span>
                </li>
              ))}
              <li className="pl-[18px] text-[12px] text-ink-3">Pays {formatUsd(c.payout)} only if {c.against ? "at least one pick loses" : "every pick wins"}</li>
            </ul>
          )}
        </div>
        <div className="num shrink-0 text-right">
          <span className="money block text-[15px] font-semibold text-ink">{formatUsd(c.stake)}</span>
          <span className="block text-[12px] font-semibold text-brand-ink">{share}%</span>
        </div>
      </button>
    </li>
  );
}
