"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getJson, peek, remember } from "@/lib/client/api";
import { LoadError } from "@/components/ui/LoadError";
import { AnimatePresence, motion } from "motion/react";
import clsx from "clsx";
import { useMe } from "@/components/app/MeProvider";
import { Avatar } from "@/components/ui/Avatar";
import { Segmented } from "@/components/ui/Segmented";
import { ButtonLink } from "@/components/ui/Button";
import { Delayed } from "@/components/ui/Delayed";
import { Mascot } from "@/components/Mascot";
import { EyeIcon, usePrivateMode } from "@/components/Feel";
import { haptic } from "@/lib/client/feel";
import { SportIcon } from "@/components/SportIcon";
import { TIMINGS, formatOdds, formatUsd } from "@/lib/filters";
import { leagueLabel, sportLabel } from "@/lib/sports";

interface FeedItem {
  id: string;
  address: string;
  name: string;
  profileImage: string | null;
  side: "BUY" | "SELL";
  title: string;
  outcome: string;
  outcomeIndex: number;
  bet: { selection: string; market: string; event: string };
  price: number;
  usd: number;
  sport: string;
  league: string;
  eventSlug: string;
  timestamp: number;
}

export default function PortfolioPage() {
  const { me, patchFollows } = useMe();
  const [hidden, toggleHidden] = usePrivateMode();
  const [tab, setTab] = useState<"feed" | "bettors">("feed");
  const [feed, setFeed] = useState<FeedItem[] | null>(() => peek<{ items: FeedItem[] }>("/api/feed")?.data.items ?? null);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const follows = me?.follows ?? [];

  useEffect(() => {
    let live = true;
    const loadFeed = () =>
      getJson<{ items: FeedItem[] }>("/api/feed", { retries: 1 })
        .then((d) => {
          if (!live) return;
          remember("/api/feed", d);
          setFeed(d.items ?? []);
          setFeedError(null);
        })
        .catch((e: Error) => live && setFeedError(e.message));
    loadFeed();
    // refresh every 15 s while the tab is visible
    const t = setInterval(() => document.visibilityState === "visible" && loadFeed(), 15_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [follows.length, attempt]);

  // optimistic: the button flips at once; if the server says no, it flips back
  const mute = async (address: string, hours: number) => {
    haptic();
    const until = muteUntil(hours);
    const before = follows.find((f) => f.address === address)?.mutedUntil ?? null;
    patchFollows((l) => l.map((f) => (f.address === address ? { ...f, mutedUntil: until } : f)));
    const r = await fetch("/api/follow", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ address, hours }) }).catch(() => null);
    if (!r?.ok) patchFollows((l) => l.map((f) => (f.address === address ? { ...f, mutedUntil: before } : f)));
  };

  if (me && follows.length === 0) {
    return (
      <div>
        <h1 className="display pt-6 text-[40px] sm:text-[48px]">Portfolio</h1>
        <div className="mt-8 rounded-[32px] bg-surface p-8 text-center">
          <div className="mx-auto flex w-fit justify-center">
            <Mascot size={88} animate />
          </div>
          <h2 className="title mt-5 text-[24px]">Your first bettor goes here</h2>
          <p className="mx-auto mt-2 max-w-[320px] text-[16px] text-ink-2">Pick someone with a record you trust. Every bet they place will show up here, live. Phone alerts are coming soon.</p>
          <ButtonLink href="/app/discover" size="lg" className="mt-6">
            Find bettors
          </ButtonLink>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-end justify-between gap-3 pt-6">
        <h1 className="display text-[40px] sm:text-[48px]">Portfolio</h1>
        <button onClick={() => (haptic(), toggleHidden())} aria-pressed={hidden} aria-label={hidden ? "Show amounts" : "Hide amounts"} className="press mb-1 flex h-11 w-11 items-center justify-center rounded-full bg-surface text-ink-2">
          <EyeIcon off={hidden} />
        </button>
      </div>
      <p className="mt-2 text-[16px] text-ink-2">
        {follows.length} bettor{follows.length === 1 ? "" : "s"} · their new bets show up here as they place them
      </p>

      {!me?.user?.telegram && me?.user?.telegramLink && (
        <Link href="/app/account" className="press mt-4 flex items-center justify-between rounded-[22px] bg-[#2AABEE] p-4 text-white">
          <span>
            <span className="block text-[16px] font-semibold">Connect Telegram</span>
            <span className="text-[14px] text-white/90">Get their bets on your phone</span>
          </span>
          <span className="text-[22px]">→</span>
        </Link>
      )}

      <Segmented
        value={tab}
        onChange={setTab}
        className="mt-5 w-full"
        options={[
          { key: "feed", label: "Live feed" },
          { key: "bettors", label: `Bettors (${follows.length})` },
        ]}
      />

      <AnimatePresence mode="wait">
        {tab === "feed" ? (
          <motion.div key="feed" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-4 space-y-2">
            {feed === null && feedError ? (
              <LoadError message={feedError} onRetry={() => (setFeedError(null), setAttempt((a) => a + 1))} />
            ) : feed === null ? (
              <Delayed>
                {Array.from({ length: 4 }, (_, i) => (
                  <div key={i} className="skeleton h-24 rounded-[22px]" />
                ))}
              </Delayed>
            ) : feed.length === 0 ? (
              <div className="rounded-[22px] bg-surface p-6 text-center">
                <div className="text-[16px] font-semibold">Quiet for now</div>
                <p className="mt-1 text-[15px] text-ink-2">Your bettors haven&apos;t placed a matching sports bet recently. The moment they do, it shows up here.</p>
              </div>
            ) : (
              <AnimatePresence initial={false}>
                {feed.map((it) => (
                  <motion.div layout key={it.id} initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3 rounded-[22px] bg-surface p-4">
                    <Avatar address={it.address} src={it.profileImage} name={it.name} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[15px] font-semibold">{it.name}</span>
                        <span className="shrink-0 text-[12px] text-ink-3">{ago(it.timestamp)}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[13px] text-ink-3">
                        <SportIcon sport={it.sport} size={14} /> <span className="truncate">{it.bet.market} · {it.bet.event || leagueLabel(it.league)}</span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-bold", it.side === "BUY" ? "bg-win-soft text-win" : "bg-loss-soft text-loss")}>{it.side === "BUY" ? "BET" : "SOLD EARLY"}</span>
                        <span className="flex min-w-0 items-baseline gap-1.5 text-[15px] font-semibold">
                          <span className="min-w-0 truncate">{it.bet.selection}</span>
                          {it.side === "BUY" && <span className="num shrink-0 text-ink-3">@ {formatOdds(it.price)}</span>}
                        </span>
                        <span className="num money ml-auto shrink-0 text-[15px] font-semibold">{formatUsd(it.usd)}</span>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            )}
          </motion.div>
        ) : (
          <motion.div key="bettors" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-4 space-y-2">
            {follows.map((f) => {
              const muted = f.mutedUntil && new Date(f.mutedUntil) > new Date();
              const rules = f.mode === "all" ? ["Every bet"] : [...f.sports.map(sportLabel), ...f.timing.map((t) => TIMINGS.find((x) => x.key === t)?.label ?? t), ...(f.minSize ? [`${formatUsd(f.minSize)}+`] : [])];
              return (
                <div key={f.address} className="rounded-[22px] bg-surface p-4">
                  <Link href={`/app/bettor/${f.address}${f.mode === "custom" && f.sports.length ? `?s=${f.sports.join(",")}` : ""}`} className="flex items-center gap-3">
                    <Avatar address={f.address} src={f.profileImage} name={f.name} size={44} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[16px] font-semibold">{f.name}</div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {rules.map((r) => (
                          <span key={r} className="rounded-full bg-surface-2 px-2 py-0.5 text-[12px] font-medium text-ink-2">
                            {r}
                          </span>
                        ))}
                        {f.includeSells && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[12px] font-medium text-ink-2">+ sells</span>}
                      </div>
                    </div>
                    <span className="text-ink-3">›</span>
                  </Link>
                  <div className="mt-3 flex gap-2">
                    {me?.user?.telegram && (
                      <button onClick={() => mute(f.address, muted ? 0 : 24)} className={clsx("press h-10 flex-1 rounded-full text-[13px] font-semibold", muted ? "bg-lime text-on-lime" : "bg-surface-2")}>
                        {muted ? "Alerts muted · unmute" : "Mute alerts 24h"}
                      </button>
                    )}
                    <Link href={`/app/bettor/${f.address}?edit=1`} className="press flex h-10 flex-1 items-center justify-center rounded-full bg-surface-2 text-[13px] font-semibold">
                      Change which bets
                    </Link>
                  </div>
                </div>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function muteUntil(hours: number) {
  return hours ? new Date(Date.now() + hours * 3600_000).toISOString() : null;
}

function ago(ts: number) {
  const s = Math.max(1, Math.floor(Date.now() / 1000 - ts));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
