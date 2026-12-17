"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { ErrorNote } from "@/components/ui/ErrorNote";
import { useApi } from "@/lib/client/api";
import { useNow } from "@/lib/client/useNow";
import { type GameSummary, type GamesResponse } from "@/lib/games";
import { LeagueLogo, LiveDot, TeamLogo, dayLabel, isLive, kickoff } from "@/components/app/games/parts";

/** Search covers games only: live and upcoming, matched by team or league. */
export default function SearchPage() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { data, error: loadError } = useApi<GamesResponse>("/api/games", 60_000);
  const now = useNow(60_000);

  const needle = text.trim().toLowerCase();
  const all = data?.games ?? [];
  const matches = needle
    ? all.filter((g) => [g.teams[0].name, g.teams[0].short, g.teams[1].name, g.teams[1].short, g.leagueName].some((t) => t.toLowerCase().includes(needle)))
    : all;
  const live = matches.filter((g) => isLive(g, now));
  const upcoming = matches.filter((g) => !isLive(g, now));

  const open = (e: React.FormEvent) => {
    e.preventDefault();
    if (matches.length && needle) return router.push(`/app/game/${matches[0].slug}`);
    setError(needle ? `No live or upcoming game matches "${text.trim()}". Try a team or league name.` : "Type a team or a league.");
  };

  return (
    <div>
      <header className="pt-2">
        <button onClick={() => (history.length > 1 ? router.back() : router.push("/app"))} aria-label="Back" className="press flex h-11 w-11 items-center justify-center rounded-full bg-surface text-ink">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
      </header>
      <h1 className="display mt-6 text-[40px] sm:text-[48px]">Search games</h1>

      <form onSubmit={open} className="mt-5 flex items-center gap-2 rounded-full bg-surface p-1.5 pl-5 ring-2 ring-transparent transition-shadow duration-200 focus-within:ring-brand-ink">
        <svg width="18" height="18" viewBox="0 0 24 24" className="shrink-0 text-ink-3" aria-hidden>
          <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4-4" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
        <input
          value={text}
          onChange={(e) => (setText(e.target.value), setError(null))}
          placeholder="Team or league"
          aria-label="Team or league"
          type="search"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          aria-invalid={!!error}
          className="h-11 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-ink-3"
        />
      </form>
      <ErrorNote error={error ?? (loadError ? "Games didn't load. Check your connection, then open Search again." : null)} className="mt-2" />

      {data && matches.length === 0 && (
        <p className="mt-6 px-1 text-[15px] text-ink-3">
          {needle ? <>No live or upcoming game matches &ldquo;{text.trim()}&rdquo;.</> : "No live or upcoming games right now."}
        </p>
      )}
      {live.length > 0 && <GameList title="Live now" games={live} now={now} live />}
      {upcoming.length > 0 && <GameList title="Upcoming" games={upcoming} now={now} />}
    </div>
  );
}

function GameList({ title, games, now, live = false }: { title: string; games: GameSummary[]; now: number | null; live?: boolean }) {
  return (
    <section className="mt-8" aria-live="polite">
      <h2 className="title mb-3 flex items-center gap-2 text-[20px]">
        {live && <LiveDot />}
        {title}
      </h2>
      <div className="overflow-hidden rounded-[22px] bg-surface">
        {games.map((g) => (
          <Link key={g.slug} href={`/app/game/${g.slug}`} className="press flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
            <span className="flex shrink-0 -space-x-1.5">
              <TeamLogo team={g.teams[0]} size={28} />
              <TeamLogo team={g.teams[1]} size={28} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[16px] font-semibold">
                {g.teams[0].short} vs {g.teams[1].short}
              </div>
              <div className="flex items-center gap-1.5 truncate text-[13px] text-ink-3">
                <LeagueLogo src={g.leagueLogo} size={12} />
                {g.leagueName} · {live ? "Live now" : now !== null ? `${dayLabel(g.startTime, now)} · ${kickoff(g.startTime)}` : kickoff(g.startTime)}
                {g.topCount > 0 && ` · ${g.topCount} top ${g.topCount === 1 ? "bettor" : "bettors"}`}
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
