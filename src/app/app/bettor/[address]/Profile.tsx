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
import { sportLabel } from "@/lib/sports";
import { matchTeams, plainBet } from "@/lib/betFormat";
import { haptic } from "@/lib/client/feel";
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
  // The All sports switch changes the headline numbers only: open bets and recent results always stay on the chosen sport.
  const inFilter = (p: { sport: string; timing: string }) => (!filter.sports.length || filter.sports.includes(p.sport as never)) && (!filter.timing.length || filter.timing.includes(p.timing as TimingKey));
  const positions = data.positions.filter(inFilter);
  const recent = data.recent.filter(inFilter);
  const sportName = filter.sports.length === 1 ? sportLabel(filter.sports[0]) : null;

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
          <SportsBlock s={view} activeSports={filter.sports} onPick={(sport) => {
              setScope("filter");
              setParams({ s: sport });
            }} />
        </motion.div>
      </AnimatePresence>
      {/* Outside the switch above, so changing the headline figures doesn't reset a filter or close the open bets. */}
      <RecentBlock key={filter.sports.join()} recent={recent} settled={data.filtered.bets} sport={sportName} />
      <PositionsBlock positions={positions} sport={sportName} total={Math.max(data.bettor.openCount ?? 0, data.positions.length)} />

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


/** Open bets: closed until tapped, so the page leads with their record and results. */
function PositionsBlock({ positions, sport, total }: { positions: Data["positions"]; sport: string | null; total: number }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const list = all ? positions : positions.slice(0, 6);
  const what = sport ? `${sport.toLowerCase()} ` : "";
  if (!positions.length) return <section className="mt-8"><EmptyCard text={`No open ${what}bets right now.`} /></section>;
  return (
    <section className="mt-8 overflow-hidden rounded-[22px] bg-surface">
      <h2>
        <button onClick={() => (haptic(), setOpen(!open))} aria-expanded={open} aria-controls="open-bets" className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
          <span className="title flex-1 text-[18px]">{sport ? `Open ${what}bets` : "Open bets"}</span>
          <span className="num text-[14px] text-ink-3">{sport ? (positions.length >= 60 ? "Largest 60" : positions.length) : total}</span>
          <Chevron className={clsx("text-ink-3 transition-transform duration-200", open && "rotate-180")} />
        </button>
      </h2>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div id="open-bets" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden">
            <ul>
              {list.map((p) => (
                <BetRow
                  key={p.id}
                  bet={p.bet}
                  sport={p.sport}
                  foot={p.gameStartAt ? gameTime(p.gameStartAt) : null}
                  // Like a bet slip: stake, odds and what it returns if it wins. No live profit:
                  // that moves with the market price, which a sportsbook bettor can't trade on.
                  right={
                    <>
                      <span className="block text-[15px] font-semibold">
                        <span className="money">{formatUsd(p.cost)}</span> <span className="font-medium text-ink-3">@ {formatOdds(p.avgPrice)}</span>
                      </span>
                      <span className="block text-[13px] text-ink-3">
                        returns <span className="money">{formatUsd(p.size)}</span>
                      </span>
                    </>
                  }
                />
              ))}
            </ul>
            {positions.length > 6 && <MoreButton all={all} n={positions.length} onClick={() => setAll(!all)} />}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

/** One bet, readable in full: what they bet on, the match, then the small print. Text wraps, never cut off. */
function BetRow({ bet, sport, lead, foot, right }: { bet: Data["recent"][number]["bet"]; sport: string; lead?: React.ReactNode; foot?: React.ReactNode; right: React.ReactNode }) {
  const { pick, market } = plainBet(bet, sport);
  return (
    <li className="flex items-start gap-3 border-t border-line px-4 py-3 first:border-t-0">
      {lead}
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <div className="text-[15px] leading-snug font-semibold">{pick}</div>
        <div className="mt-0.5 text-[13px] leading-snug text-ink-2">{[market, bet.event].filter(Boolean).join(" · ")}</div>
        {foot && <div className="mt-0.5 text-[13px] leading-snug text-ink-3">{foot}</div>}
      </div>
      <div className="num shrink-0 text-right">{right}</div>
    </li>
  );
}

function RecentBlock({ recent, settled, sport }: { recent: Data["recent"]; settled: number; sport: string | null }) {
  const [league, setLeague] = useState("");
  const [team, setTeam] = useState("");
  const [all, setAll] = useState(false);
  const rows = useMemo(() => recent.map((r) => ({ ...r, teams: (matchTeams(r.bet.event) ?? []) as string[] })), [recent]);
  const inLeague = rows.filter((r) => !league || r.leagueName === league);
  const leagues = countBy(rows.map((r) => r.leagueName)).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  const teams = countBy(inLeague.flatMap((r) => r.teams)).sort((a, b) => a.name.localeCompare(b.name));
  // Season-long bets ("to win the league") have no match, so a league can come without teams.
  const anyTeams = rows.some((r) => r.teams.length);
  // A refresh can drop the last bet of the chosen league or team: fall back to everything rather than an empty list.
  const shown = inLeague.filter((r) => !team || r.teams.includes(team));
  const list = shown.length ? shown : rows;
  const won = list.filter((r) => r.pnl > 0).length;
  const net = list.reduce((t, r) => t + r.pnl, 0);
  const what = sport ? `${sport.toLowerCase()} ` : "";
  const title = sport ? `Recent ${what}results` : "Recent results";
  const players = rows.length > 0 && rows.every((r) => r.sport === "tennis" || r.sport === "combat");
  if (!recent.length)
    return (
      <Block title={title}>
        <EmptyCard text={settled > 0 ? `Their latest settled ${what}bets are still being read from Polymarket. They'll show here after their next update.` : `No settled ${what}bets to show.`} />
      </Block>
    );
  return (
    <Block title={title}>
      {(leagues.length > 1 || anyTeams) && (
        <div className="mb-2 flex gap-2">
          {leagues.length > 1 && (
            <PickOne
              label="League or cup"
              none="All leagues"
              value={league}
              options={leagues}
              onChange={(v) => {
                setLeague(v);
                // keep the team only if it played in the new league
                if (team && v && !rows.some((r) => r.leagueName === v && r.teams.includes(team))) setTeam("");
              }}
            />
          )}
          {anyTeams && <PickOne disabled={!teams.length} label={players ? "Player" : "Team"} none={players ? "All players" : "All teams"} value={team} options={teams} onChange={setTeam} />}
        </div>
      )}
      <p aria-live="polite" className="num mb-2 px-1 text-[13px] text-ink-3">
        {league || team ? "" : "Last "}
        {list.length} {list.length === 1 ? "bet" : "bets"} · {won} won ·{" "}
        <span className={clsx("font-semibold", net >= 0 ? "text-win" : "text-loss")}>
          <Signed n={net} />
        </span>
      </p>
      <div className="overflow-hidden rounded-[22px] bg-surface">
        <ul>
          {(all ? list : list.slice(0, 6)).map((r) => (
            <BetRow
              key={r.id}
              bet={r.bet}
              sport={r.sport}
              lead={
                // Money back (a cancelled game, say) is neither won nor lost.
                <span role="img" aria-label={isEven(r.pnl) ? "Money back" : r.pnl > 0 ? "Won" : "Lost"} className={clsx("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-bold", isEven(r.pnl) ? "bg-surface-2 text-ink-3" : r.pnl > 0 ? "bg-win-soft text-win" : "bg-loss-soft text-loss")}>
                  {isEven(r.pnl) ? "–" : r.pnl > 0 ? "W" : "L"}
                </span>
              }
              foot={[r.teams.length && r.leagueName !== "Other" ? r.leagueName : null, shortDate(r.settledAt)].filter(Boolean).join(" · ")}
              right={
                <>
                  <span className={clsx("block text-[15px] font-semibold", Math.abs(r.pnl) < 0.5 ? "text-ink-3" : r.pnl > 0 ? "text-win" : "text-loss")}>
                    <Signed n={r.pnl} />
                  </span>
                  <span className="block text-[13px] text-ink-3">
                    <span className="money">{formatUsd(r.cost)}</span> bet
                  </span>
                </>
              }
            />
          ))}
        </ul>
        {list.length > 6 && <MoreButton all={all} n={list.length} onClick={() => setAll(!all)} />}
      </div>
    </Block>
  );
}

/** Filter pill over the phone's own picker: nothing to learn, and long lists scroll natively. */
function PickOne({ label, none, value, options, onChange, disabled }: { disabled?: boolean; label: string; none: string; value: string; options: { name: string; n: number }[]; onChange: (v: string) => void }) {
  return (
    <span className={clsx("relative flex min-w-0 flex-1 items-center rounded-full transition-colors", disabled && "opacity-50", value ? "bg-ink text-bg" : "bg-surface text-ink")}>
      <select aria-label={label} disabled={disabled} value={value} onChange={(e) => (haptic(), onChange(e.target.value))} className="h-11 w-full min-w-0 cursor-pointer appearance-none truncate rounded-full bg-transparent pr-9 pl-4 text-[16px] font-semibold">
        <option value="" className="bg-surface text-ink">{none}</option>
        {options.map((o) => (
          <option key={o.name} value={o.name} className="bg-surface text-ink">
            {o.name} ({o.n})
          </option>
        ))}
      </select>
      <Chevron className="pointer-events-none absolute right-3.5" />
    </span>
  );
}

function MoreButton({ all, n, onClick }: { all: boolean; n: number; onClick: () => void }) {
  return (
    <button onClick={() => (haptic(), onClick())} aria-expanded={all} className="min-h-11 w-full border-t border-line py-3 text-[14px] font-semibold text-brand-ink active:bg-surface-2">
      {all ? "Show less" : `Show all ${n}`}
    </button>
  );
}

function Chevron({ className }: { className?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={clsx("shrink-0", className)} aria-hidden>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/** "+$450", "-$80", or a plain "$0" when it rounds to nothing. */
const Signed = ({ n }: { n: number }) => (
  <>
    {n >= 0.5 ? "+" : ""}
    <span className="money">{formatUsd(Math.abs(n) < 0.5 ? 0 : n)}</span>
  </>
);
const isEven = (pnl: number) => Math.abs(pnl) < 0.005;

function countBy(names: string[]) {
  const m = new Map<string, number>();
  for (const x of names) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].map(([name, n]) => ({ name, n }));
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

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
