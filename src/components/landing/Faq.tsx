"use client";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { FREE_UNTIL_LABEL } from "@/lib/plan";

const QA = [
  { q: "Where do the records come from?", a: "From Polymarket, the largest prediction market. Every bet there is placed with real money and is public, so a record can't be faked or edited after the fact. We read those bets and rank the people behind them. CopyBet isn't part of Polymarket." },
  { q: "Do I need a Polymarket account?", a: "No. You see each pick and the odds the bettor got, then decide what to do: bet it on Polymarket, at your usual sportsbook, or not at all. Lines and odds can differ between places, so check them before you bet." },
  { q: "How do I see their bets?", a: "Follow a bettor and their new bets show up in your Portfolio as they place them. Phone alerts are coming soon." },
  { q: "What does it cost?", a: `Nothing. Every feature is free until ${FREE_UNTIL_LABEL}, with no card needed. Before anything changes, we'll tell you inside the app first.` },
  { q: "Can I follow only some of a bettor's bets?", a: "Yes. Follow everything they bet, or only the bets that match your filter: certain sports, a minimum stake, or bets placed a certain time before the game." },
  { q: "How are bettors ranked?", a: "By their real, settled results: ROI, profit and win rate, for the sport and time period you choose. To be ranked, a bettor needs at least 30 settled bets and 5 wins in that period, so one lucky long shot can't top the list. Accounts that often bet both sides of the same game (more than 1 market in 20) are left out, because they're trading, not picking." },
  { q: "Does CopyBet guarantee results?", a: "No. CopyBet is a research tool: it shows top bettors' real records and their new bets. You decide what to bet. For informational purposes. Past results don't guarantee future results. Only bet what you can afford to lose." },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="divide-y divide-line rounded-[32px] bg-white px-6 sm:px-8">
      {QA.map((x, i) => (
        <div key={x.q}>
          <button onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-center justify-between gap-4 py-5 text-left sm:py-6">
            <span className="title text-[16px] sm:text-[20px]">{x.q}</span>
            <motion.span animate={{ rotate: open === i ? 45 : 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-2">
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
                <path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </motion.span>
          </button>
          <AnimatePresence initial={false}>
            {open === i && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden">
                <p className="max-w-[720px] pb-6 text-[15px] leading-[1.55] text-ink-2 sm:text-[17px]">{x.a}</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ))}
    </div>
  );
}
