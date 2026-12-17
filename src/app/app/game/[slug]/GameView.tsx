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
import { type GameBettor, type GameDetail, type GameRecord, type GameTeam, type Side } from "@/lib/games";
import { formatPct, formatUsd } from "@/lib/filters";
import { sportLabel } from "@/lib/sports";
import { plainBet } from "@/lib/betFormat";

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
      {g.bettors.length > 0 ? <Money g={g} /> : <NoBettors sport={g.sport} />}
      {g.bettors.length > 0 && <WhoIsOn g={g} sport={sport} />}
      <p className="mt-8 px-2 text-center text-[13px] text-ink-3">
        Bets are read from Polymarket and update every minute. Percentages are the share of the money on that bet, against the other side of the same bet. Top bettors are everyone on Polymarket&apos;s sports leaderboards (the top 1,000 by profit all time, this month or this week). Records are their settled {sport.toLowerCase()} bets only. Past results don&apos;t promise future ones. This isn&apos;t betting advice.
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
      className="relative overflow-hidden rounded-[32px] p-4 pb-6 text-white"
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
      <div className="mt-6 grid grid-cols-[1fr_auto_1fr] items-start gap-2">
        <HeroTeam team={g.teams[0]} odds={g.odds.a} />
        <div className="flex flex-col items-center pt-6 text-center">
          {live ? (
            <span className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[13px] font-bold text-loss">
              <LiveDot />
              Live
            </span>
          ) : (
            <>
              <span className="num text-[22px] font-semibold">{kickoff(g.startTime)}</span>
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
      <span className="flex h-[76px] w-[76px] items-center justify-center rounded-full bg-white shadow-[0_10px_24px_-12px_rgba(0,0,0,.5)]">
        <TeamLogo team={team} size={52} />
      </span>
      <span className="title mt-3 w-full text-[18px] leading-tight [overflow-wrap:anywhere]">{team.short}</span>
      {odds !== null && (
        <span className="mt-1 text-[13px] text-white/75">
          Odds <span className="num font-semibold text-white">{decimal(odds)}</span>
        </span>
      )}
    </div>
  );
}

const sideColor = (g: GameDetail, s: Side) => (s === "draw" ? "var(--surface-3)" : (g.teams[s === "a" ? 0 : 1].color ?? (s === "a" ? "var(--brand)" : "var(--ink)")));

function NoBettors({ sport }: { sport: string }) {
  return (
    <section className="mt-3 rounded-[28px] bg-surface p-6 text-center">
      <h2 className="title text-[22px]">No top bettors on this game yet</h2>
      <p className="mx-auto mt-2 max-w-[340px] text-[16px] text-ink-2">Most of them bet closer to the start, so check back later.</p>
      <ButtonLink href={`/app?sp=${sport}`} variant="soft" className="mt-5">
        See other games
      </ButtonLink>
    </section>
  );
}

/**
 * Where the top bettors' money is: one line per market, the side with the most money on it.
 * Money sets the order and the percentage; the number of people sits next to it, so neither a crowd
 * of $1 bets nor one big bettor can pass for a consensus (see lib/money).
 */
function Money({ g }: { g: GameDetail }) {
  const [all, setAll] = useState(false);
  const n = g.bettors.length;
  const total = g.bettors.reduce((t, b) => t + b.stake, 0);
  const lines = all ? g.money : g.money.slice(0, 3);
  return (
    <section className="mt-3 rounded-[24px] bg-surface p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="title text-[17px]">Where the money is</h2>
        <span className="num shrink-0 text-[13px] text-ink-3">
          <span className="money">{formatUsd(total)}</span> · {n} top {n === 1 ? "bettor" : "bettors"}
        </span>
      </div>
      <ul className="mt-3 space-y-3.5">
        {lines.map((l) => {
          const bet = plainBet(l, g.sport);
          const share = Math.round(l.share * 100);
          return (
            <li key={`${l.market}|${l.selection}`}>
              <div className="flex items-baseline justify-between gap-3 text-[15px] font-semibold">
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {bet.pick}
                  {bet.market && <span className="text-[13px] font-medium text-ink-3"> {bet.market.toLowerCase()}</span>}
                </span>
                <span className="num shrink-0">{share}%</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                <div className={clsx("h-full rounded-full", l.mostlyOne || l.bettors === 1 ? "bg-ink-3" : "bg-brand")} style={{ width: `${share}%` }} />
              </div>
              <div className="num mt-1 flex justify-between gap-3 text-[13px] text-ink-3">
                <span>
                  <span className="money">{formatUsd(l.stake)}</span> · {l.mostlyOne ? `mostly 1 of ${l.bettors} bettors` : `${l.bettors} ${l.bettors === 1 ? "bettor" : "bettors"}`}
                </span>
                <span className="shrink-0">{l.against || "nobody"} the other way</span>
              </div>
            </li>
          );
        })}
      </ul>
      {g.money.length > 3 && (
        <button onClick={() => (haptic(), setAll(!all))} aria-expanded={all} className="press -mb-2 mt-1 min-h-11 w-full text-[14px] font-semibold text-brand-ink">
          {all ? "Show less" : `${g.money.length - 3} more ${g.money.length === 4 ? "bet" : "bets"}`}
        </button>
      )}
    </section>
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
    return out.sort((x, y) => key(y) - key(x) || y.stake - x.stake);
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
  const bets = all ? b.bets : b.bets.slice(0, 3);
  const r = b.records[period];
  const when = period === "all" ? "" : ` · ${period === "7d" ? "7 days" : "30 days"}`;
  return (
    <li className="rounded-[24px] bg-surface p-4">
      <div className="flex items-center gap-3">
        <Link href={`/app/bettor/${b.address}?s=${g.sport}`} className="press flex min-w-0 flex-1 items-center gap-3">
          <Avatar address={b.address} src={b.profileImage} name={b.name} size={44} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[16px] font-semibold text-ink">{b.name}</div>
            <div className="text-[13px] leading-snug text-ink-3">
              {r ? (
                <>
                  <span className={clsx("money font-semibold", r.profit >= 0 ? "text-win" : "text-loss")}>{formatUsd(r.profit)}</span> in {sport.toLowerCase()}
                  {when} · {formatPct(r.roi)} ROI · {Math.round(winRate(r))}% won · {r.bets} {r.bets === 1 ? "bet" : "bets"}
                </>
              ) : (
                <>
                  No settled {sport.toLowerCase()} bets {period === "all" ? "yet" : `in the last ${period === "7d" ? "7" : "30"} days`}
                </>
              )}
            </div>
          </div>
        </Link>
      </div>
      <ul className="mt-3 space-y-1.5">
        {bets.map((x, i) => {
          const bet = plainBet(x, g.sport);
          return (
            <li key={i} className="flex items-center gap-2.5 rounded-[16px] bg-surface-2 px-3 py-2">
              {x.side && x.side !== "draw" ? (
                <TeamLogo team={g.teams[x.side === "a" ? 0 : 1]} size={18} />
              ) : (
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: x.side ? sideColor(g, x.side) : "var(--ink-3)" }} />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-[14px] leading-snug font-semibold text-ink [overflow-wrap:anywhere]">{bet.pick}</div>
                {bet.market && <div className="text-[12px] text-ink-3">{bet.market}</div>}
              </div>
              <div className="num shrink-0 text-right text-[13px] text-ink-2">
                <span className="money font-semibold text-ink">{formatUsd(money(x))}</span>
                {x.stake !== null && x.price !== null ? ` @ ${decimal(x.price)}` : x.stake === null ? " now" : ""}
              </div>
            </li>
          );
        })}
      </ul>
      {b.bets.length > 3 && (
        <button onClick={() => (haptic(), setAll(!all))} className="press mt-1.5 h-9 w-full rounded-full text-[14px] font-semibold text-brand-ink">
          {all ? "Show fewer" : `Show all ${b.bets.length} bets · ${formatUsd(b.stake)}`}
        </button>
      )}
    </li>
  );
}
