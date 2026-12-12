"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import Link from "next/link";
import { FilterPanel, useMatchCount } from "@/components/app/FilterPanel";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { haptic } from "@/lib/client/feel";
import { useMe } from "@/components/app/MeProvider";
import { type BettorFilter, describeFilter, emptyFilter, filterToParams, paramsToFilter } from "@/lib/filters";
import { sportLabel } from "@/lib/sports";
import { ErrorNote } from "@/components/ui/ErrorNote";
import { Avatar } from "@/components/ui/Avatar";
import { useApi } from "@/lib/client/api";
import { useNow } from "@/lib/client/useNow";
import { type GamesResponse } from "@/lib/games";
import { LeagueLogo, TeamLogo, dayLabel, isLive, kickoff } from "@/components/app/games/parts";

type Hit = { address: string; name: string; profileImage: string | null; tracked: boolean; flagged: boolean };

const READY: { name: string; sub: string; color: string; f: Partial<BettorFilter> }[] = [
  { name: "NFL sharps", sub: "30d ROI 10%+, 30+ bets", color: "#DDE6FF", f: { sports: ["football"], roi: { min: 10 }, bets: { min: 30 } } },
  { name: "NBA sharps", sub: "30d ROI 10%+, 30+ bets", color: "#FFE2CC", f: { sports: ["basketball"], roi: { min: 10 }, bets: { min: 30 } } },
  { name: "Football sharps", sub: "30d ROI 10%+, 30+ bets", color: "#D6F5E3", f: { sports: ["soccer"], roi: { min: 10 }, bets: { min: 30 } } },
  { name: "Early birds", sub: "Bet 24h+ before kickoff", color: "#ECE3FF", f: { timing: ["early"], roi: { min: 5 } } },
  { name: "Live bettors", sub: "Bet during the game", color: "#FFE0E3", f: { timing: ["live"], roi: { min: 0 } } },
  { name: "Consistent", sub: "Win rate 55%+, 100+ bets", color: "#F1F9C9", f: { winRate: { min: 55 }, bets: { min: 100 }, timeframe: "all" } },
  { name: "Hot this week", sub: "Most profit, last 7 days", color: "#DDF3FA", f: { timeframe: "7d", sort: "profit", profit: { min: 1000 } } },
  { name: "Undiscovered", sub: "ROI 15%+, barely copied", color: "#EDE7DD", f: { roi: { min: 15 }, followers: { max: 1 } } },
];

export default function SearchPage() {
  const router = useRouter();
  const { me, refresh } = useMe();
  const [f, setF] = useState<BettorFilter>(emptyFilter());
  const [wallet, setWallet] = useState("");
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [removed, setRemoved] = useState<string[]>([]);
  const n = useMatchCount(f);
  const query = wallet.trim();
  const isId = /0x[0-9a-fA-F]{40}/.test(query);
  const nameQuery = !isId && query.length >= 2 ? query : "";
  const [hits, setHits] = useState<{ q: string; results: Hit[] } | null>(null);
  useEffect(() => {
    if (!nameQuery) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/bettors/find?q=${encodeURIComponent(nameQuery)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : { results: [] }))
        .then((j: { results: Hit[] }) => setHits({ q: nameQuery, results: j.results }))
        .catch(() => {});
    }, 250);
    return () => (clearTimeout(t), ctrl.abort());
  }, [nameQuery]);
  const shown = nameQuery && hits?.q === nameQuery ? hits.results : null;
  // Games in the next two days whose team or league matches what they typed.
  const { data: gamesData } = useApi<GamesResponse>("/api/games", 60_000);
  const now = useNow(60_000);
  const needle = nameQuery.toLowerCase();
  const games = needle
    ? (gamesData?.games ?? []).filter((g) => [g.teams[0].name, g.teams[0].short, g.teams[1].name, g.teams[1].short, g.leagueName].some((t) => t.toLowerCase().includes(needle))).slice(0, 6)
    : [];
  const go = (x: BettorFilter) => router.push(`/app/discover?${filterToParams(x)}`);

  const lookup = (e: React.FormEvent) => {
    e.preventDefault();
    const m = wallet.match(/0x[0-9a-fA-F]{40}/);
    if (m) return router.push(`/app/bettor/${m[0].toLowerCase()}`);
    if (games.length) return router.push(`/app/game/${games[0].slug}`);
    if (shown?.length) return router.push(`/app/bettor/${shown[0].address}`);
    setLookupError(
      query.length >= 2
        ? `No game or Polymarket bettor matches "${query}". Check the spelling, or paste a bettor's Polymarket profile link instead.`
        : "Type a team, a bettor's name, or paste their Polymarket profile link.",
    );
  };

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSaving(true);
    setSaveError(null);
    try {
      const r = await fetch("/api/searches", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: (name.trim() || describeFilter(f, sportLabel).join(", ") || "My search").slice(0, 60), query: filterToParams(f).toString() }), signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error);
      haptic("success");
      setNaming(false);
      setName("");
      refresh();
    } catch (err) {
      haptic("warn");
      // the name they typed stays in the box
      setSaveError(!navigator.onLine ? "You're offline, so this search wasn't saved. Reconnect, then tap Save search again." : (err as Error).message || "Our server didn't save this search. Your name is still here: tap Save search again.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    haptic();
    setRemoved((r) => [...r, id]);
    const r = await fetch(`/api/searches?id=${id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) setRemoved((x) => x.filter((v) => v !== id));
    else refresh();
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
      <h1 className="display mt-6 text-[40px] sm:text-[48px]">Search</h1>

      <form onSubmit={lookup} className="mt-5 flex items-center gap-2 rounded-full bg-surface p-1.5 pl-5 ring-2 ring-transparent transition-shadow duration-200 focus-within:ring-brand-ink">
        <svg width="18" height="18" viewBox="0 0 24 24" className="shrink-0 text-ink-3" aria-hidden>
          <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4-4" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
        <input
          value={wallet}
          onChange={(e) => (setWallet(e.target.value), setLookupError(null))}
          placeholder="Team, bettor or Polymarket link"
          aria-label="Team, bettor name, or Polymarket profile link"
          type="search"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          aria-invalid={!!lookupError}
          className="h-11 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-ink-3"
        />
        {wallet.trim() && (
          <Button size="sm" className="h-11" type="submit">
            Open
          </Button>
        )}
      </form>
      <ErrorNote error={lookupError} className="mt-2" />
      {games.length > 0 && (
        <div className="mt-2 overflow-hidden rounded-[22px] bg-surface" aria-live="polite">
          <div className="px-4 pt-3 pb-1 text-[13px] font-semibold text-ink-3">Games</div>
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
                  {isLive(g, now) ? "Live now" : now !== null ? `${dayLabel(g.startTime, now)} · ${kickoff(g.startTime)}` : kickoff(g.startTime)}
                  {g.topCount > 0 && ` · ${g.topCount} top ${g.topCount === 1 ? "bettor" : "bettors"}`}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
      {shown && (shown.length > 0 || games.length === 0) && (
        <div className="mt-2 overflow-hidden rounded-[22px] bg-surface" aria-live="polite">
          {games.length > 0 && <div className="px-4 pt-3 pb-1 text-[13px] font-semibold text-ink-3">Bettors</div>}
          {shown.length ? (
            shown.map((h) => (
              <Link key={h.address} href={`/app/bettor/${h.address}`} className="press flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                <Avatar address={h.address} src={h.profileImage} name={h.name} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[16px] font-semibold">{h.name}</div>
                  <div className="truncate text-[13px] text-ink-3">{h.flagged ? "Often bets both sides · not ranked" : h.tracked ? "Sports bettor on Polymarket" : "Polymarket account · record loads when you open it"}</div>
                </div>
              </Link>
            ))
          ) : (
            <div className="px-5 py-4 text-[15px] text-ink-3">No game or Polymarket bettor matches &ldquo;{nameQuery}&rdquo;. Try another spelling, or paste a profile link.</div>
          )}
        </div>
      )}

      {me?.searches.filter((s) => !removed.includes(s.id)).length ? (
        <section className="mt-8">
          <h2 className="title mb-3 text-[20px]">Your searches</h2>
          <div className="space-y-2">
            {me.searches.filter((s) => !removed.includes(s.id)).map((s) => (
              <div key={s.id} className="flex items-center gap-2 rounded-[22px] bg-surface p-2 pl-5">
                <Link href={`/app/discover?${s.query}`} className="min-w-0 flex-1 py-2">
                  <div className="truncate text-[16px] font-semibold">{s.name}</div>
                  <div className="truncate text-[13px] text-ink-3">{describeFilter(paramsToFilter(new URLSearchParams(s.query)), sportLabel, { includeTimeframe: true }).join(" · ")}</div>
                </Link>
                <button
                  aria-label="Delete search"
                  onClick={() => remove(s.id)}
                  className="press flex h-10 w-10 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-8">
        <h2 className="title mb-3 text-[20px]">Ready-made</h2>
        <div className="no-scrollbar -mx-4 flex snap-x gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6">
          {READY.map((r, i) => (
            <motion.button
              key={r.name}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.04 }}
              onClick={() => go({ ...emptyFilter(), ...r.f })}
              className="press flex h-[132px] w-[150px] shrink-0 snap-start flex-col justify-between rounded-[24px] p-4 text-left text-on-lime"
              style={{ background: r.color }}
            >
              <span className="text-[17px] leading-tight font-semibold">{r.name}</span>
              <span className="text-[13px] leading-snug opacity-70">{r.sub}</span>
            </motion.button>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="title mb-1 text-[20px]">Build your own</h2>
        <p className="mb-5 text-[15px] text-ink-2">Combine anything. Leave it empty to see everyone.</p>
        <FilterPanel value={f} onChange={setF} bleed="-mx-4 px-4 sm:-mx-6 sm:px-6" />
      </section>

      <div className="sticky bottom-[96px] z-10 mt-4 flex gap-2">
        <Button variant="soft" size="lg" className="shrink-0 px-5" onClick={() => (setNaming(true), setSaveError(null))} aria-label="Save search">
          Save
        </Button>
        <Button size="lg" className="min-w-0 flex-1 px-4" onClick={() => go(f)} disabled={n === 0}>
          {n === null ? "Show bettors" : n === 0 ? "No bettors match" : `Show ${n} bettor${n === 1 ? "" : "s"}`}
        </Button>
      </div>

      <Sheet open={naming} onClose={() => setNaming(false)} title="Name this search">
        <form onSubmit={save}>
          <input
            autoFocus
            value={name}
            onChange={(e) => (setName(e.target.value), setSaveError(null))}
            placeholder={describeFilter(f, sportLabel).join(", ") || "My search"}
            aria-label="Search name"
            maxLength={60}
            autoCapitalize="sentences"
            enterKeyHint="done"
            className="h-14 w-full rounded-2xl bg-surface px-5 text-[17px] outline-none ring-2 ring-transparent focus:ring-brand-ink"
          />
          <ErrorNote error={saveError} className="mt-3" />
          <Button type="submit" size="lg" className="mt-4 mb-2 w-full" disabled={saving}>
            {saving ? "Saving…" : "Save search"}
          </Button>
        </form>
      </Sheet>
    </div>
  );
}
