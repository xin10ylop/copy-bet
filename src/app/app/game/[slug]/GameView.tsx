"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { motion } from "motion/react";
import clsx from "clsx";
import { useApi } from "@/lib/client/api";
import { useNow } from "@/lib/client/useNow";
import { haptic } from "@/lib/client/feel";
import { Avatar } from "@/components/ui/Avatar";
import { LoadError } from "@/components/ui/LoadError";
import { Delayed, SlowHint } from "@/components/ui/Delayed";
import { ButtonLink } from "@/components/ui/Button";
import { FollowSheet } from "@/components/app/FollowSheet";
import { useMe } from "@/components/app/MeProvider";
import { LeagueLogo, LiveDot, SplitBar, TeamLogo, countdown, dayLabel, isLive, kickoff, pct } from "@/components/app/games/parts";
import { type GameBettor, type GameDetail, type GameTeam, type Side, sideName } from "@/lib/games";
import { emptyFilter, formatPct, formatUsd } from "@/lib/filters";
import { sportLabel, type SportKey } from "@/lib/sports";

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
      <SmartMoney g={g} />
      <Odds g={g} />
      {g.lines.length > 0 && <Lines g={g} />}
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
  const title = `${g.teams[0].short} vs ${g.teams[1].short}`;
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
      setNote("Link copied");
    } catch {
      setNote("Couldn't copy the link. Copy it from the address bar.");
    }
    setTimeout(() => setNote(null), 2600);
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
        <div className="relative">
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
      {odds !== null && <span className="mt-1 text-[13px] text-white/75">{pct(odds)} to win</span>}
    </div>
  );
}

const sideColor = (g: GameDetail, s: Side) => (s === "draw" ? "var(--surface-3)" : (g.teams[s === "a" ? 0 : 1].color ?? (s === "a" ? "var(--brand)" : "var(--ink)")));

function SmartMoney({ g }: { g: GameDetail }) {
  const n = g.bettors.length;
  if (n === 0)
    return (
      <section className="mt-3 rounded-[28px] bg-surface p-6 text-center">
        <span className="rounded-full bg-lime px-3 py-1 text-[13px] font-bold text-on-lime">Top bettors</span>
        <h2 className="title mt-4 text-[22px]">No top bettors on this game yet</h2>
        <p className="mx-auto mt-2 max-w-[340px] text-[16px] text-ink-2">Most of them bet closer to the start, so check back later.</p>
        <ButtonLink href={`/app?sp=${g.sport}`} variant="soft" className="mt-5">
          See other games
        </ButtonLink>
      </section>
    );
  const sides = (["a", "draw", "b"] as const).filter((s) => g.split[s] > 0);
  const total = g.bettors.reduce((t, b) => t + b.stake, 0);
  const onSide = (s: Side) => g.bettors.filter((b) => b.side === s);
  const staked = (s: Side) => onSide(s).reduce((t, b) => t + b.bets.filter((x) => x.side === s).reduce((u, x) => u + (x.stake ?? x.value ?? 0), 0), 0);
  const other = n - sides.reduce((t, s) => t + g.split[s], 0);
  const leader = sides.slice().sort((x, y) => g.split[y] - g.split[x])[0];
  const clear = leader && sides.length > 0 && sides.every((s) => s === leader || g.split[s] < g.split[leader]);
  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: 0.05 }} className="mt-3 rounded-[28px] bg-surface p-5">
      <span className="rounded-full bg-lime px-3 py-1 text-[13px] font-bold text-on-lime">Top bettors</span>
      <h2 className="title mt-4 text-[24px] leading-tight">
        <span className="num">{n}</span> top {n === 1 ? "bettor is" : "bettors are"} on this game
      </h2>
      <p className="mt-1 text-[16px] text-ink-2">
        <span className="money num font-semibold text-ink">{formatUsd(total)}</span> on {g.lines.length} different {g.lines.length === 1 ? "bet" : "bets"}
        {clear && sides.length > 1 && (
          <>
            . To win, most back <span className="font-semibold text-ink">{leader === "draw" ? "a draw" : sideName(g, leader)}</span>
          </>
        )}
        .
      </p>
      {sides.length > 0 && (
        <>
          <SplitBar g={g} className="mt-4 h-3" />
          <ul className="mt-4 space-y-2.5">
            {sides.map((s) => (
              <li key={s} className="flex items-center justify-between gap-3 text-[15px]">
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: sideColor(g, s) }} />
                  <span className="truncate font-semibold text-ink">{s === "draw" ? "Draw" : `${sideName(g, s)} to win`}</span>
                </span>
                <span className="num shrink-0 text-ink-2">
                  {g.split[s]} {g.split[s] === 1 ? "bettor" : "bettors"}
                  {staked(s) > 0 && <span className="money"> · {formatUsd(staked(s))}</span>}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {other > 0 && (
        <p className="mt-3 text-[14px] text-ink-3">
          {other} more {other === 1 ? "is" : "are"} on other bets only (totals, spreads, props) or on both teams.
        </p>
      )}
    </motion.section>
  );
}

function Odds({ g }: { g: GameDetail }) {
  const cells = [
    { label: g.teams[0].short, p: g.odds.a },
    ...(g.odds.draw !== null ? [{ label: "Draw", p: g.odds.draw }] : []),
    { label: g.teams[1].short, p: g.odds.b },
  ];
  if (cells.every((c) => c.p === null)) return null;
  return (
    <section className="mt-3 rounded-[28px] bg-surface p-5">
      <h2 className="text-[15px] font-semibold text-ink-2">Market odds to win</h2>
      <div className={clsx("mt-3 grid gap-2", cells.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
        {cells.map((c) => (
          <div key={c.label} className="rounded-[18px] bg-surface-2 px-3 py-3 text-center">
            <div className="truncate text-[13px] font-medium text-ink-3">{c.label}</div>
            <div className="num title mt-0.5 text-[22px] text-ink">{pct(c.p)}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

const money = (b: { stake: number | null; value: number | null }) => b.stake ?? b.value ?? 0;

function Lines({ g }: { g: GameDetail }) {
  const [all, setAll] = useState(false);
  const shown = all ? g.lines : g.lines.slice(0, 8);
  return (
    <section className="mt-7">
      <h2 className="title px-1 text-[22px]">What they&apos;re betting on</h2>
      <p className="mt-1 px-1 text-[14px] text-ink-3">Every bet the top bettors hold on this game, most popular first.</p>
      <ul className="mt-3 overflow-hidden rounded-[24px] bg-surface">
        {shown.map((l, i) => (
          <li key={`${l.market}|${l.selection}`} className={clsx("flex items-center gap-3 px-4 py-3", i > 0 && "border-t border-line")}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: l.side ? sideColor(g, l.side) : "var(--ink-3)" }} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-semibold text-ink">{l.selection}</div>
              <div className="truncate text-[13px] text-ink-3">{l.market}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className="num text-[15px] font-semibold text-ink">
                {l.bettors} {l.bettors === 1 ? "bettor" : "bettors"}
              </div>
              <div className="money num text-[13px] text-ink-3">{formatUsd(l.stake)}</div>
            </div>
          </li>
        ))}
      </ul>
      {g.lines.length > 8 && (
        <button onClick={() => (haptic(), setAll(!all))} className="press mt-2 h-11 w-full rounded-full text-[15px] font-semibold text-brand-ink">
          {all ? "Show fewer" : `Show all ${g.lines.length} bets`}
        </button>
      )}
    </section>
  );
}

type Sort = "record" | "stake";

function WhoIsOn({ g, sport }: { g: GameDetail; sport: string }) {
  const { me } = useMe();
  const [sort, setSort] = useState<Sort>("record");
  // Kept after closing so the sheet can animate out with its content.
  const [follow, setFollow] = useState<GameBettor | null>(null);
  const [open, setOpen] = useState(false);
  const list = sort === "record" ? g.bettors : [...g.bettors].sort((x, y) => y.stake - x.stake);
  return (
    <section className="mt-7">
      <div className="flex items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <h2 className="title text-[22px]">Who&apos;s on it</h2>
          <p className="mt-1 text-[14px] text-ink-3">Their record is {sport.toLowerCase()} only.</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2" role="tablist" aria-label="Sort bettors">
        {(
          [
            ["record", `Best at ${sport.toLowerCase()}`],
            ["stake", "Biggest bets"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={sort === k}
            onClick={() => (haptic(), setSort(k))}
            className={clsx("press h-9 rounded-full px-3.5 text-[14px] font-semibold", sort === k ? "bg-ink text-bg" : "bg-surface text-ink")}
          >
            {label}
          </button>
        ))}
      </div>
      <ul className="mt-3 space-y-2">
        {list.map((b) => (
          <BettorRow
            key={b.address}
            g={g}
            b={b}
            sport={sport}
            following={!!me?.follows.find((f) => f.address === b.address)}
            onFollow={() => (haptic(), setFollow(b), setOpen(true))}
          />
        ))}
      </ul>
      {follow && (
        <FollowSheet
          open={open}
          onClose={() => setOpen(false)}
          bettor={{ address: follow.address, name: follow.name, profileImage: follow.profileImage }}
          bettorSports={[g.sport]}
          filter={{ ...emptyFilter(), sports: [g.sport as SportKey] }}
          existing={me?.follows.find((f) => f.address === follow.address) ?? null}
        />
      )}
    </section>
  );
}

function BettorRow({ g, b, sport, following, onFollow }: { g: GameDetail; b: GameBettor; sport: string; following: boolean; onFollow: () => void }) {
  const [all, setAll] = useState(false);
  const bets = all ? b.bets : b.bets.slice(0, 3);
  const r = b.record;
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
                  <span className={clsx("money font-semibold", r.profit >= 0 ? "text-win" : "text-loss")}>{formatUsd(r.profit)}</span> in {sport.toLowerCase()} · {formatPct(r.roi)} ROI · {r.bets} {r.bets === 1 ? "bet" : "bets"}
                </>
              ) : (
                <>No settled {sport.toLowerCase()} bets yet</>
              )}
            </div>
          </div>
        </Link>
        <button onClick={onFollow} className={clsx("press h-9 shrink-0 rounded-full px-4 text-[14px] font-semibold", following ? "bg-surface-2 text-ink-2" : "bg-brand text-white")}>
          {following ? "Following" : "Follow"}
        </button>
      </div>
      <ul className="mt-3 space-y-1.5">
        {bets.map((x, i) => (
          <li key={i} className="flex items-center gap-2.5 rounded-[16px] bg-surface-2 px-3 py-2">
            {x.side && x.side !== "draw" ? (
              <TeamLogo team={g.teams[x.side === "a" ? 0 : 1]} size={18} />
            ) : (
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: x.side ? sideColor(g, x.side) : "var(--ink-3)" }} />
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-semibold text-ink">{x.selection}</div>
              <div className="truncate text-[12px] text-ink-3">{x.market}</div>
            </div>
            <div className="num shrink-0 text-right text-[13px] text-ink-2">
              <span className="money font-semibold text-ink">{formatUsd(money(x))}</span>
              {x.stake !== null && x.price !== null ? ` at ${Math.round(x.price * 100)}¢` : x.stake === null ? " now" : ""}
            </div>
          </li>
        ))}
      </ul>
      {b.bets.length > 3 && (
        <button onClick={() => (haptic(), setAll(!all))} className="press mt-1.5 h-9 w-full rounded-full text-[14px] font-semibold text-brand-ink">
          {all ? "Show fewer" : `Show all ${b.bets.length} bets · ${formatUsd(b.stake)}`}
        </button>
      )}
    </li>
  );
}
