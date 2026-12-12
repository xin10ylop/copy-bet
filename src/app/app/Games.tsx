"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import { motion } from "motion/react";
import clsx from "clsx";
import { prefetch, useApi } from "@/lib/client/api";
import { useNow } from "@/lib/client/useNow";
import { haptic } from "@/lib/client/feel";
import { LoadError } from "@/components/ui/LoadError";
import { Delayed, SlowHint } from "@/components/ui/Delayed";
import { LogoMark } from "@/components/Logo";
import { Onboarding } from "@/components/app/Onboarding";
import { SearchButton } from "@/components/app/SearchButton";
import { LeagueLogo, LiveDot, SplitBar, TeamLogo, countdown, dayLabel, isLive, kickoff } from "@/components/app/games/parts";
import { type GameSummary, type GamesResponse, sideName } from "@/lib/games";

export function Games() {
  const sp = useSearchParams();
  const league = sp.get("lg");
  const { data, error, retryable, reload } = useApi<GamesResponse>("/api/games", 60_000);
  const now = useNow(30_000);

  // Keep the list current while the screen is open (counts move as bettors place bets).
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && reload(), 120_000);
    return () => clearInterval(t);
  }, [reload]);

  const pick = (code: string | null) => {
    haptic();
    history.replaceState(null, "", code ? `/app?lg=${code}` : "/app");
  };

  const games = useMemo(() => (data ? data.games.filter((g) => !league || g.league === league) : []), [data, league]);
  const featured = useMemo(() => {
    const best = games.reduce<GameSummary | null>((b, g) => (!b || g.topCount > b.topCount ? g : b), null);
    return best && best.topCount >= 3 ? best : null;
  }, [games]);
  const sections = useMemo(() => {
    const out: { label: string; games: GameSummary[] }[] = [];
    const live = games.filter((g) => isLive(g, now));
    if (live.length) out.push({ label: "Live now", games: live });
    for (const g of games) {
      if (isLive(g, now)) continue;
      const label = now === null ? "Upcoming" : dayLabel(g.startTime, now);
      const last = out[out.length - 1];
      if (last && last.label === label) last.games.push(g);
      else out.push({ label, games: [g] });
    }
    return out;
  }, [games, now]);
  const leagueName = data?.leagues.find((l) => l.code === league)?.name;

  return (
    <div>
      <Onboarding presetSport={null} onDone={() => {}} />

      <header className="flex items-center justify-between pt-2">
        <Link href="/" aria-label="CopyBet home" className="press flex h-11 min-w-11 items-center">
          <LogoMark size={36} follow />
        </Link>
        <SearchButton />
      </header>

      <h1 className="display mt-6 text-[40px] sm:text-[48px]">Games</h1>
      <p className="mt-2 max-w-[440px] text-[16px] text-ink-2">Pick a game and see which top bettors have money on it, and on which side.</p>

      <div className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6" role="tablist" aria-label="Leagues">
        <LeagueChip on={!league} onClick={() => pick(null)}>
          All
        </LeagueChip>
        {(data?.leagues ?? []).map((l) => (
          <LeagueChip key={l.code} on={league === l.code} onClick={() => pick(l.code)}>
            <LeagueLogo src={l.logo} size={20} />
            {l.short}
          </LeagueChip>
        ))}
      </div>

      {error && !data ? (
        <div className="mt-6">
          <LoadError message={error} onRetry={reload} retryable={retryable} />
        </div>
      ) : !data ? (
        <Delayed>
          <GamesSkeleton />
          <SlowHint ms={2500} text="Loading the next two days of games from Polymarket…" />
        </Delayed>
      ) : games.length === 0 ? (
        <div className="mt-6 rounded-[28px] bg-surface p-8 text-center">
          <div className="title text-[22px]">No {leagueName ?? ""} games in the next 2 days</div>
          <p className="mx-auto mt-2 max-w-[320px] text-[16px] text-ink-2">Polymarket opens markets a day or two before kickoff. Try another league, or find bettors by sport.</p>
          <div className="mt-6 flex flex-col items-center gap-2">
            {league && (
              <button onClick={() => pick(null)} className="press h-12 rounded-full bg-brand px-6 text-[15px] font-semibold text-white">
                Show all leagues
              </button>
            )}
            <Link href="/app/discover" className="press flex h-12 items-center rounded-full px-6 text-[15px] font-semibold text-brand-ink">
              Go to Discover
            </Link>
          </div>
        </div>
      ) : (
        <>
          {featured && <Featured g={featured} now={now} />}
          {sections.map((s) => (
            <section key={s.label} className="mt-7">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink-2">
                {s.label === "Live now" && <LiveDot />}
                {s.label}
                <span className="text-ink-3">· {s.games.length}</span>
              </h2>
              <ul className="mt-3 overflow-hidden rounded-[24px] bg-surface">
                {s.games.map((g, i) => (
                  <li key={g.slug} className={clsx(i > 0 && "border-t border-line")}>
                    <GameRow g={g} live={isLive(g, now)} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="mt-8 px-2 text-center text-[13px] text-ink-3">
            Top bettors are the profitable ones on our leaderboard (at least 30 bets in that sport). Positions come from Polymarket and update through the day.
          </p>
        </>
      )}
    </div>
  );
}

function LeagueChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button role="tab" aria-selected={on} onClick={onClick} className={clsx("press flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-[15px] font-semibold whitespace-nowrap", on ? "bg-ink text-bg" : "bg-surface text-ink")}>
      {children}
    </button>
  );
}

const warm = (slug: string) => () => prefetch(`/api/games/${slug}`, 45_000);

function Featured({ g, now }: { g: GameSummary; now: number | null }) {
  const live = isLive(g, now);
  const sides = (["a", "draw", "b"] as const).filter((s) => g.split[s] > 0);
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
      <Link href={`/app/game/${g.slug}`} onPointerDown={warm(g.slug)} onMouseEnter={warm(g.slug)} className="press mt-6 block rounded-[28px] bg-brand p-5 text-white shadow-[0_24px_48px_-28px_rgba(22,82,240,.6)]">
        <div className="flex items-center justify-between gap-3">
          <span className="rounded-full bg-lime px-3 py-1 text-[13px] font-bold text-on-lime">Most top bettors</span>
          <span className="flex items-center gap-1.5 text-[14px] font-medium text-white/80">
            <LeagueLogo src={g.leagueLogo} size={16} />
            {live ? "Live" : now !== null ? `${dayLabel(g.startTime, now)} · ${kickoff(g.startTime)}` : kickoff(g.startTime)}
          </span>
        </div>
        <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <FeaturedTeam team={g.teams[0]} />
          <span className="text-[15px] font-semibold text-white/60">vs</span>
          <FeaturedTeam team={g.teams[1]} />
        </div>
        <div className="mt-5 flex items-baseline gap-2">
          <span className="display num text-[44px]">{g.topCount}</span>
          <span className="text-[16px] font-medium text-white/85">top bettors are on this game</span>
        </div>
        {sides.length > 0 && (
          <>
            <SplitBar g={g} tone="brand" className="mt-3" />
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[14px] font-medium text-white/85">
              {sides.map((s) => (
                <span key={s} className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ background: s === "a" ? "var(--lime)" : s === "b" ? "#fff" : "rgba(255,255,255,.35)" }} />
                  {g.split[s]} on {sideName(g, s)}
                </span>
              ))}
            </div>
          </>
        )}
        {!live && now !== null && <div className="mt-4 text-[13px] font-semibold text-lime">Starts {countdown(g.startTime, now)} →</div>}
      </Link>
    </motion.div>
  );
}

function FeaturedTeam({ team }: { team: GameSummary["teams"][number] }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-2 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white">
        <TeamLogo team={team} size={44} />
      </span>
      <span className="w-full truncate text-[16px] font-semibold">{team.short}</span>
    </div>
  );
}

function GameRow({ g, live }: { g: GameSummary; live: boolean }) {
  return (
    <Link href={`/app/game/${g.slug}`} onPointerDown={warm(g.slug)} onMouseEnter={warm(g.slug)} className="press flex items-center gap-4 px-4 py-3.5 active:bg-surface-2">
      <div className="flex w-[68px] shrink-0 flex-col items-start gap-1">
        {live ? (
          <span className="flex items-center gap-1.5 text-[13px] font-bold text-loss">
            <LiveDot />
            Live
          </span>
        ) : (
          <span className="num text-[14px] font-semibold whitespace-nowrap text-ink">{kickoff(g.startTime)}</span>
        )}
        <span className="flex items-center" title={g.leagueName}>
          <LeagueLogo src={g.leagueLogo} size={16} />
          <span className="sr-only">{g.leagueName}</span>
        </span>
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        {g.teams.map((t) => (
          <div key={t.name} className="flex items-center gap-2.5">
            <TeamLogo team={t} size={24} />
            <span className="truncate text-[16px] font-semibold text-ink">{t.short}</span>
          </div>
        ))}
      </div>
      {g.topCount > 0 ? (
        <span className="shrink-0 rounded-full bg-brand-soft px-3 py-1.5 text-[13px] font-semibold text-brand-ink">
          <span className="num">{g.topCount}</span> top {g.topCount === 1 ? "bettor" : "bettors"}
        </span>
      ) : (
        <span className="shrink-0 rounded-full bg-surface-2 px-3 py-1.5 text-[13px] font-medium text-ink-3">None yet</span>
      )}
    </Link>
  );
}

function GamesSkeleton() {
  return (
    <div className="mt-6 animate-pulse" aria-hidden>
      <div className="h-[260px] rounded-[28px] bg-surface" />
      <div className="mt-7 h-4 w-24 rounded-full bg-surface" />
      <div className="mt-3 overflow-hidden rounded-[24px] bg-surface">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className={clsx("flex items-center gap-4 px-4 py-4", i > 0 && "border-t border-line")}>
            <div className="h-4 w-12 rounded-full bg-surface-2" />
            <div className="flex-1 space-y-2.5">
              <div className="h-4 w-32 rounded-full bg-surface-2" />
              <div className="h-4 w-24 rounded-full bg-surface-2" />
            </div>
            <div className="h-7 w-24 rounded-full bg-surface-2" />
          </div>
        ))}
      </div>
    </div>
  );
}
