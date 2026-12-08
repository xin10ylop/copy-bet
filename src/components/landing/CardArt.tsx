"use client";
// Illustrations for the showcase cards. Built from HTML/SVG + motion (no videos),
// and only animated while on screen.
import { motion, useInView } from "motion/react";
import { useContext, useEffect, useRef, useState } from "react";
import { DealtContext } from "./deal";
import clsx from "clsx";
import { Avatar } from "../ui/Avatar";
import { SportIcon } from "../SportIcon";
import { Mascot } from "../Mascot";
import { formatOdds, formatPct, formatUsd } from "@/lib/filters";
import { timeAgo } from "@/lib/time";
import { useNow } from "@/lib/client/useNow";
import { leagueLabel, sportLabel } from "@/lib/sports";
import type { PhoneAlert, PhoneBettor, PhoneCompare } from "./HeroPhone";

const EASE = [0.22, 1, 0.36, 1] as const;

function useLoop(ms: number, steps: number) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { margin: "-10% 0px" });
  const inView = useContext(DealtContext) && seen;
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!inView) return;
    const t = setInterval(() => setStep((s) => (s + 1) % steps), ms);
    return () => clearInterval(t);
  }, [inView, ms, steps]);
  return { ref, inView, step };
}


/** Blue card: a slab of the leaderboard rising into the card. */
export function ArtLeaderboard({ bettors }: { bettors: PhoneBettor[] }) {
  const { ref, inView } = useLoop(9999, 1);
  return (
    <div ref={ref} className="absolute inset-0">
      <motion.div initial={{ rotate: -14, scale: 0 }} animate={inView ? { rotate: -10, scale: 1 } : {}} transition={{ type: "spring", stiffness: 260, damping: 14, delay: 0.7 }} className="absolute top-3 right-5 z-20 rounded-full bg-lime px-3 py-1 text-[14px] font-bold text-on-lime shadow-[0_10px_24px_-10px_rgba(16,23,58,.35)]">
        #1 this month
      </motion.div>
      <div className="absolute inset-x-5 top-12 bottom-0 rounded-t-[24px] bg-white p-3 text-[#10173a] shadow-[0_-10px_40px_rgba(16,23,58,.15)]">
        {bettors.slice(0, 4).map((b, i) => (
          <motion.div key={b.address} initial={{ opacity: 0, y: 24 }} animate={inView ? { opacity: 1, y: 0 } : {}} transition={{ delay: 0.15 + i * 0.12, duration: 0.6, ease: EASE }} className={clsx("flex items-center gap-2.5 rounded-2xl p-2", i === 0 && "bg-[#f1f4ff]")}>
            <span className="w-4 text-center text-[12px] font-bold text-[#5f6788]">{i + 1}</span>
            <Avatar address={b.address} src={b.profileImage} name={b.name} size={34} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold">{b.name}</span>
              <span className="flex items-center gap-1 text-[11.5px] text-[#545c80]">
                <SportIcon sport={b.sport} size={12} /> {sportLabel(b.sport)}
              </span>
            </span>
            <span className="text-right text-[15px] leading-tight font-semibold text-[#067a4a]">
              {formatUsd(b.profit)}
              <span className="block text-[11px] font-medium text-[#545c80]">{formatPct(b.roi)} ROI</span>
            </span>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

/** Lime card: one sport vs everything else. */
export function ArtSplit({ compare, name }: { compare: PhoneCompare | null; name: string }) {
  const { ref, inView } = useLoop(9999, 1);
  const c = compare ?? { sport: "basketball", sportRoi: 0, otherRoi: 0, sportBets: 0, otherBets: 0 };
  return (
    <div ref={ref} className="absolute inset-0 flex flex-col justify-end p-6">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={inView ? { opacity: 1, y: 0 } : {}} transition={{ duration: 0.6, ease: EASE }} className="flex items-center gap-2">
        <span className="flex items-center gap-1.5 rounded-full bg-[#10173a] px-3 py-1.5 text-[13px] font-semibold text-white">
          <SportIcon sport={c.sport} size={15} /> {sportLabel(c.sport)} only
        </span>
        <span className="truncate text-[13px] font-medium opacity-60">{name}</span>
      </motion.div>
      <div className="display num mt-2 text-[72px] leading-none text-[#0a7f4c]">
        {formatPct(c.sportRoi)}
      </div>
      <div className="mt-1 text-[14px] font-medium opacity-70">ROI on {c.sportBets.toLocaleString("en-US")} settled bets · last 30 days</div>
      <motion.div initial={{ rotate: 0, opacity: 0, x: 30 }} animate={inView ? { rotate: 6, opacity: 1, x: 0 } : {}} transition={{ delay: 0.9, type: "spring", stiffness: 200, damping: 16 }} className="absolute top-8 right-5 rounded-2xl bg-white px-3.5 py-2.5 text-right shadow-[0_14px_30px_-12px_rgba(16,23,58,.4)]">
        <div className="text-[11px] font-medium text-[#5f6788]">Everything else</div>
        <div className={clsx("text-[22px] font-semibold", c.otherRoi >= 0 ? "text-[#10173a]" : "text-[#c22a46]")}>{formatPct(c.otherRoi)}</div>
      </motion.div>
    </div>
  );
}

/** White card: rules switching on, one by one. */
export function ArtFollow() {
  const { ref, step } = useLoop(1100, 5);
  const rows = ["Every bet they place", "Only Basketball", "Only bets over $500", "Game day bets"];
  const on = (i: number) => (i === 0 ? false : step >= i);
  return (
    <div ref={ref} className="absolute inset-0 flex flex-col justify-end gap-2 p-5">
      {rows.map((r, i) => (
        <div key={r} className="flex items-center justify-between rounded-2xl bg-[#f1f4ff] px-4 py-3 text-[15px] font-medium text-[#10173a]">
          {r}
          <span className={clsx("relative h-7 w-12 rounded-full transition-colors duration-500", on(i) ? "bg-[#1652f0]" : "bg-[#dfe5fb]")}>
            <span className={clsx("absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform duration-500 ease-brand", on(i) ? "translate-x-6" : "translate-x-1")} />
          </span>
        </div>
      ))}
      <div className="absolute top-0 left-1/2 -translate-x-1/2">
        <Mascot size={120} animate />
      </div>
    </div>
  );
}

/** Peach card: their new bet landing at the top of your Portfolio. */
export function ArtAlerts({ alert, name, sport }: { alert: PhoneAlert | null; name: string; sport: string }) {
  const { ref, inView } = useLoop(9999, 1);
  const now = useNow();
  if (!alert) return <div ref={ref} />;
  const rows = [
    { who: name, pick: `${alert.outcome} @ ${formatOdds(alert.price)}`, sub: `${leagueLabel(alert.league)} · ${alert.market} · ${alert.title}`, usd: formatUsd(alert.usd), when: now ? timeAgo(alert.placedAt, now) : "" },
  ];
  return (
    <div ref={ref} className="absolute inset-0 overflow-hidden px-4 pt-4">
      <div className="mb-2 flex items-center justify-between px-1 text-[12px] font-semibold text-[#545c80]">
        <span>YOUR PORTFOLIO</span>
        <span className="flex items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 text-[#10173a]">
          <SportIcon sport={sport} size={12} /> {sportLabel(sport)} only
        </span>
      </div>
      {rows.map((r) => (
        <motion.div key={r.pick} initial={{ opacity: 0, y: -30, scale: 0.95 }} animate={inView ? { opacity: 1, y: 0, scale: 1 } : {}} transition={{ type: "spring", stiffness: 260, damping: 24, delay: 0.2 }} className="rounded-[20px] bg-white p-3 shadow-[0_12px_30px_-14px_rgba(16,23,58,.35)]">
          <div className="flex items-center gap-2 text-[11.5px] text-[#545c80]">
            <Mascot size={18} />
            <span className="truncate font-semibold text-[#10173a]">{r.who}</span>
            <span className="ml-auto shrink-0">{r.when}</span>
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="rounded-full bg-[#dbf6e9] px-2 py-0.5 text-[10.5px] font-bold text-[#056b41]">BET</span>
            <span className="min-w-0 truncate text-[13.5px] font-semibold text-[#10173a]">{r.pick}</span>
            <span className="ml-auto shrink-0 text-[13px] font-semibold text-[#10173a]">{r.usd}</span>
          </div>
          <div className="mt-1 truncate text-[12px] text-[#545c80]">{r.sub}</div>
        </motion.div>
      ))}
      <div className="mt-2 space-y-2 opacity-60">
        <div className="h-[74px] rounded-[20px] bg-white/70" />
        <div className="h-[74px] rounded-[20px] bg-white/50" />
      </div>
    </div>
  );
}

/** White card: a record filling in, bet by bet — wins and losses, nothing hidden. */
export function ArtRecord() {
  const { ref, inView } = useLoop(9999, 1);
  // An illustrative pattern of settled bets (no numbers, no claims).
  const pattern = "WWLWLWWLWWLWLWWWLWLW".split("");
  return (
    <div ref={ref} className="absolute inset-0 flex flex-col justify-end p-5">
      <div className="absolute top-1 left-1/2 -translate-x-1/2">
        <Mascot size={96} animate />
      </div>
      <div className="grid grid-cols-5 gap-1.5">
        {pattern.map((r, i) => (
          <motion.span
            key={i}
            initial={{ opacity: 0, scale: 0.4 }}
            animate={inView ? { opacity: 1, scale: 1 } : {}}
            transition={{ delay: 0.2 + i * 0.06, type: "spring", stiffness: 400, damping: 20 }}
            className={clsx("flex h-9 items-center justify-center rounded-xl text-[13px] font-bold", r === "W" ? "bg-[#dbf6e9] text-[#0a7f4c]" : "bg-[#fde3e8] text-[#c93a52]")}
          >
            {r}
          </motion.span>
        ))}
      </div>
      <div className="mt-3 text-[13px] font-medium text-[#545c80]">Every settled bet. Verified, never edited.</div>
    </div>
  );
}

/** Coral card: tilted market stickers. */
export function ArtMarkets() {
  const { ref, inView } = useLoop(9999, 1);
  const stickers = [
    { t: "Moneyline", x: "6%", y: "8%", r: -10, s: "football" },
    { t: "Spread", x: "46%", y: "4%", r: 8, s: "basketball" },
    { t: "Over / Under", x: "18%", y: "34%", r: 6, s: "soccer" },
    { t: "Live", x: "60%", y: "36%", r: -8, s: "tennis" },
    { t: "Props", x: "8%", y: "62%", r: -4, s: "baseball" },
    { t: "Futures", x: "48%", y: "66%", r: 10, s: "hockey" },
  ];
  return (
    <div ref={ref} className="absolute inset-0">
      {stickers.map((s, i) => (
        <motion.span
          key={s.t}
          className="absolute flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-[15px] font-semibold whitespace-nowrap text-[#10173a] shadow-[0_10px_24px_-10px_rgba(16,23,58,.35)]"
          style={{ left: s.x, top: s.y }}
          initial={{ scale: 0, rotate: 0 }}
          animate={inView ? { scale: 1, rotate: s.r } : {}}
          transition={{ scale: { type: "spring", stiffness: 260, damping: 14, delay: 0.1 + i * 0.08 }, rotate: { delay: 0.1 + i * 0.08 } }}
        >
          <SportIcon sport={s.s} size={16} />
          {s.t}
        </motion.span>
      ))}
    </div>
  );
}

/** Lavender card: a bet slip at "your bookmaker". */
export function ArtSlip({ alert }: { alert: PhoneAlert | null }) {
  const { ref, step } = useLoop(1400, 4);
  const now = useNow();
  const a = alert ?? { league: "nba", title: "Lakers vs Celtics", outcome: "Lakers", market: "Moneyline", price: 0.47, usd: 2500, placedAt: "" };
  const odds = Number(formatOdds(a.price)) || 2;
  return (
    <div ref={ref} className="absolute inset-0 flex items-end justify-center p-5">
      <motion.div initial={{ y: 30, rotate: -3 }} animate={{ y: 0, rotate: -3 }} className="w-full rounded-[22px] bg-white p-4 text-[#10173a] shadow-[0_20px_40px_-18px_rgba(16,23,58,.45)]">
        <div className="flex items-center justify-between text-[12px] font-semibold text-[#5f6788]">
          <span>THEIR PICK</span>
          <span>{now && a.placedAt ? timeAgo(a.placedAt, now) : ""}</span>
        </div>
        <div className="mt-2 flex items-baseline gap-1.5 text-[15px] font-semibold">
          <span className="min-w-0 truncate">{a.outcome}</span>
          <span className="shrink-0 text-[#5f6788]">@ {odds.toFixed(2)}</span>
        </div>
        <div className="truncate text-[12.5px] text-[#545c80]">
          {a.market} · {a.title}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
          <div className="rounded-xl bg-[#f1f4ff] py-2">
            <div className="text-[10.5px] text-[#545c80]">Odds</div>
            <div className="text-[15px] font-semibold">{odds.toFixed(2)}</div>
          </div>
          <div className="rounded-xl bg-[#f1f4ff] py-2">
            <div className="text-[10.5px] text-[#545c80]">League</div>
            <div className="truncate px-1 text-[15px] font-semibold">{leagueLabel(a.league)}</div>
          </div>
          <div className="rounded-xl bg-[#f1f4ff] py-2">
            <div className="text-[10.5px] text-[#545c80]">Their stake</div>
            <div className="text-[15px] font-semibold">{formatUsd(a.usd)}</div>
          </div>
        </div>
        <motion.div animate={step === 3 ? { scale: [1, 0.96, 1] } : {}} className={clsx("mt-3 flex h-11 items-center justify-center rounded-full text-[14px] font-semibold transition-colors duration-500", step === 3 ? "bg-[#067a4a] text-white" : "bg-[#1652f0] text-white")}>
          {step === 3 ? "Your call ✓" : "Bet or skip: you decide"}
        </motion.div>
      </motion.div>
    </div>
  );
}

/** Lime card: phone alerts, honestly marked as coming soon. */
export function ArtSpeed() {
  const { ref, inView } = useLoop(9999, 1);
  return (
    <div ref={ref} className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-[#10173a]">
      <motion.div initial={{ y: 20, opacity: 0 }} animate={inView ? { y: 0, opacity: 1 } : {}} transition={{ duration: 0.6, ease: EASE }} className="w-full max-w-[260px] rounded-[20px] bg-white/80 p-3 opacity-80 shadow-[0_12px_30px_-14px_rgba(16,23,58,.35)]">
        <div className="flex items-center gap-2 text-[11.5px] text-[#545c80]">
          <Mascot size={18} />
          <span className="font-semibold text-[#10173a]">CopyBet</span>
        </div>
        <div className="mt-1.5 h-2.5 w-3/4 rounded-full bg-[#10173a]/15" />
        <div className="mt-1.5 h-2.5 w-1/2 rounded-full bg-[#10173a]/10" />
      </motion.div>
      <motion.span initial={{ scale: 0.6, rotate: -8, opacity: 0 }} animate={inView ? { scale: 1, rotate: -4, opacity: 1 } : {}} transition={{ type: "spring", stiffness: 260, damping: 14, delay: 0.4 }} className="rounded-full bg-[#10173a] px-4 py-2 text-[15px] font-bold text-white">
        Coming soon
      </motion.span>
      <div className="text-center text-[13px] font-medium text-[#10173a]/80">Until then, every bet shows up in your Portfolio.</div>
    </div>
  );
}
