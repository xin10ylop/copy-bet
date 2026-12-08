"use client";
import { AnimatePresence, animate, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Mascot } from "../Mascot";
import { SportIcon } from "../SportIcon";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { Confetti } from "../ui/Confetti";
import { useMe } from "./MeProvider";
import type { BettorRowData } from "./BettorCard";
import type { PhoneAlert, PhoneBettor } from "../landing/HeroPhone";
import { SPORTS, leagueLabel, sportLabel, type SportKey } from "@/lib/sports";
import { TIMINGS, filterToParams, emptyFilter, formatOdds, formatPct, formatUsd, type TimingKey } from "@/lib/filters";
import { getJson } from "@/lib/client/api";
import { haptic } from "@/lib/client/feel";
import { useFocusTrap } from "@/lib/client/focus";
import { FREE_UNTIL_LABEL } from "@/lib/plan";
import { timeAgo } from "@/lib/time";
import { useNow } from "@/lib/client/useNow";
import { ErrorNote } from "../ui/ErrorNote";

/*
 * Onboarding, built from what the best apps do:
 * - the first screen is an action with real data (tap a live bet) and the "aha" happens inside onboarding;
 * - goal → "you're in the right place" → why → we say their reason back and promise a plan;
 * - one question per screen, the easiest first, nothing answered for them, pictures where they help;
 * - a progress bar that moves fast early (and "almost done" near the end);
 * - they customize the plan, watch it being built, see it, and commit by following;
 * - sign-in comes last, as a sheet. Skip (or Escape) leaves at any point.
 * Never asks for a name. Everything shown is real.
 */

interface Welcome {
  tracked: number;
  winners30d: { count: number; profit: number };
  star: PhoneBettor | null;
  alert: PhoneAlert | null;
}

const GOALS = [
  { key: "find", label: "Find bettors who actually win" },
  { key: "fast", label: "See their bets as soon as they place them" },
  { key: "check", label: "Check if a tipster is for real" },
  { key: "sharp", label: "Get sharper in my own sport" },
];

const WHYS = [
  { key: "lose", label: "I lose more than I win", echo: "stop guessing and bet alongside people with a real edge" },
  { key: "second", label: "I want a second opinion before I bet", echo: "check your bets against people with a proven record" },
  { key: "income", label: "I want betting to pay, not cost", echo: "follow bettors whose profit holds up month after month" },
  { key: "fun", label: "I love the game and want to be right more", echo: "be right more often, in the games you already watch" },
];
// answers from the landing page quiz carry over
const FROM_QUIZ: Record<string, string> = { gut: "lose", streaky: "income", sharp: "fun" };

type Step = "aha" | "goal" | "right" | "why" | "echo" | "sport" | "timing" | "build" | "plan" | "save";

export function Onboarding({ presetSport, onDone }: { presetSport: SportKey | null; onDone: (r: { sport: SportKey | null; timing: TimingKey[] }) => void }) {
  const { me, refresh, patchFollows, signIn } = useMe();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("aha");
  const [welcome, setWelcome] = useState<Welcome | null>(null);
  const [goals, setGoals] = useState<string[]>([]);
  const [why, setWhy] = useState<string | null>(null);
  const [sport, setSport] = useState<SportKey | null>(presetSport);
  const [sportPicked, setSportPicked] = useState(!!presetSport);
  const [timing, setTiming] = useState<TimingKey[]>([]);
  const [timingPicked, setTimingPicked] = useState(false);
  const [plan, setPlan] = useState<BettorRowData[] | null>(null);
  const [followed, setFollowed] = useState<string | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  useFocusTrap(dialog, open);
  // each new screen replaces the button that was focused; move focus to its heading so keyboards and screen readers follow
  useEffect(() => {
    const root = dialog.current;
    if (!root) return;
    const t = setTimeout(() => {
      if (root.contains(document.activeElement) && document.activeElement !== root) return;
      const h = root.querySelector<HTMLElement>("h1, h2");
      if (!h) return;
      h.tabIndex = -1;
      h.focus({ preventScroll: true });
    }, 260);
    return () => clearTimeout(t);
  }, [step, open]);

  useEffect(() => {
    let seen = true;
    try {
      seen = localStorage.getItem("cb_onboarded") === "1";
      const q = localStorage.getItem("cb_goal");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- carry the landing-page answer over
      if (q && FROM_QUIZ[q]) setWhy(FROM_QUIZ[q]);
    } catch {}
    // ?intro=1 replays it (Account › Replay the intro). Links from the landing page to a sport or a ranking
    // go straight to what they asked for; the quiz link (?goal=) is meant to start here, so it doesn't skip.
    const sp = new URLSearchParams(location.search);
    const replay = sp.get("intro") === "1";
    const deepLink = [...sp.keys()].some((k) => k !== "goal" && k !== "intro");
    if (sp.has("intro") || sp.has("goal")) {
      sp.delete("intro");
      sp.delete("goal");
      history.replaceState(null, "", location.pathname + (sp.toString() ? `?${sp}` : ""));
    }
    if (!replay && (seen || deepLink)) return;
    setOpen(true);
    getJson<Welcome>("/api/welcome", { retries: 1 })
      .then(setWelcome)
      .catch(() => setWelcome({ tracked: 0, winners30d: { count: 0, profit: 0 }, star: null, alert: null }));
  }, []);

  // the plan starts loading the moment the sport is known, so it's ready when the "building" screen ends
  const planKey = filterToParams({ ...emptyFilter(), sports: sport ? [sport] : [], timing, timeframe: "30d", sort: "profit" }).toString();
  useEffect(() => {
    if (!open || !["timing", "build"].includes(step)) return;
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new plan for new answers
    setPlan(null);
    getJson<{ rows: BettorRowData[] }>(`/api/bettors?limit=3&${planKey}`)
      .then((d) => live && setPlan(d.rows))
      .catch(() => live && setPlan([]));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey, open, step === "timing" || step === "build"]);

  const flow: Step[] = ["aha", "goal", "right", "why", "echo"];
  if (!presetSport) flow.push("sport");
  flow.push("timing", "build", "plan");
  if (!me?.user?.signedIn) flow.push("save");
  const at = flow.indexOf(step);
  // goal gradient: early taps move the bar a lot, so finishing feels close
  const progress = 1 - Math.pow(1 - (at + 1) / flow.length, 1.6);

  const next = () => {
    haptic();
    const n = flow[at + 1];
    if (n) setStep(n);
    else finish();
  };

  const finish = (thenSignIn = false) => {
    try {
      localStorage.setItem("cb_onboarded", "1");
    } catch {}
    setOpen(false);
    fetch("/api/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ goal: [...goals, why].filter(Boolean).join(",").slice(0, 40), ...(sport ? { favoriteSport: sport } : {}) }) }).catch(() => {});
    onDone({ sport, timing });
    if (thenSignIn) setTimeout(() => signIn({ title: "Save your plan", sub: "Sign in so your bettors and picks are kept, here and on any other device." }), 350);
  };

  const follow = async (b: BettorRowData) => {
    haptic("success");
    setFollowed(b.name);
    patchFollows((l) => [{ address: b.address, name: b.name, profileImage: b.profileImage, mode: "all", sports: [], timing: [], minSize: 0, includeSells: false, mutedUntil: null, createdAt: new Date().toISOString() }, ...l.filter((f) => f.address !== b.address)]);
    const r = await fetch("/api/follow", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: b.address, mode: "all" }) }).catch(() => null);
    if (!r?.ok) {
      setFollowed(null);
      patchFollows((l) => l.filter((f) => f.address !== b.address));
      return false;
    }
    await refresh();
    return true;
  };

  // Skip: leave now, keep whatever they've done (a follow stays), and show Discover as it is.
  const skip = () => {
    try {
      localStorage.setItem("cb_onboarded", "1");
    } catch {}
    setOpen(false);
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      try {
        localStorage.setItem("cb_onboarded", "1");
      } catch {}
      setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;
  const echo = WHYS.find((w) => w.key === why)?.echo ?? WHYS[0].echo;
  const skipButton = (
    <button onClick={skip} className="press -mr-2 h-10 rounded-full px-3 text-[15px] font-semibold text-ink-2">
      Skip
    </button>
  );

  return (
    <motion.div ref={dialog} tabIndex={-1} className="app-theme fixed inset-0 z-[45] overflow-y-auto overscroll-contain bg-bg text-ink outline-none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="dialog" aria-modal aria-label="Welcome to CopyBet">
      <div className="mx-auto flex min-h-dvh max-w-[520px] flex-col">
        {step !== "aha" && (
          <div className="sticky top-0 z-10 flex items-center gap-3 bg-bg/90 px-5 pt-[max(14px,env(safe-area-inset-top))] pb-3 backdrop-blur">
            <button onClick={() => at > 0 && setStep(flow[at - 1])} aria-label="Back" className={clsx("press -ml-2 flex h-10 w-10 items-center justify-center rounded-full text-ink-2", (at <= 0 || step === "build") && "invisible")}>
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
                <path d="m12 5-5 5 5 5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
              <motion.div className="h-full rounded-full bg-brand" animate={{ width: `${progress * 100}%` }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} />
            </div>
            {skipButton}
          </div>
        )}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={step} className="flex flex-1 flex-col" initial={{ opacity: 0, x: 28 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -28 }} transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}>
            {step === "aha" && <Aha welcome={welcome} onNext={next} onSkip={skip} />}

            {step === "goal" && (
              <Screen hero={<Hero />} title="What's on your mind?" sub="I want to… (pick all that fit)" cta="Continue" disabled={!goals.length} onNext={next}>
                <div className="space-y-2">
                  {GOALS.map((g) => (
                    <Option key={g.key} multi on={goals.includes(g.key)} onClick={() => (haptic(), setGoals((l) => (l.includes(g.key) ? l.filter((x) => x !== g.key) : [...l, g.key])))}>
                      {g.label}
                    </Option>
                  ))}
                </div>
              </Screen>
            )}

            {step === "right" && (
              <Screen hero={<Hero mood="hop" />} title="You're in the right place" cta="Continue" onNext={next}>
                {welcome && welcome.winners30d.count > 0 ? (
                  <div className="rounded-[28px] bg-surface p-6 text-center">
                    <div className="display num text-[56px] text-brand-ink">
                      <Roll to={welcome.winners30d.count} format={(n) => Math.round(n).toLocaleString("en-US")} />
                    </div>
                    <p className="mt-1 text-[17px] font-semibold">bettors we track are up this month</p>
                    <p className="mt-3 text-[15px] text-ink-2">
                      Together that&apos;s <span className="money font-semibold text-win">{formatUsd(welcome.winners30d.profit)}</span> in real, settled profit. You&apos;ll see every one of their records, and follow only the ones that fit you.
                    </p>
                  </div>
                ) : (
                  <p className="rounded-[28px] bg-surface p-6 text-[16px] text-ink-2">Every bettor here is ranked by real money on settled bets. No screenshots, no claims, nothing anyone can edit after the fact.</p>
                )}
              </Screen>
            )}

            {step === "why" && (
              <Screen hero={<Hero />} title="Why does that matter to you?" sub="Pick the one that sounds most like you." cta="Continue" disabled={!why} onNext={next}>
                <div className="space-y-2">
                  {WHYS.map((w) => (
                    <Option key={w.key} on={why === w.key} onClick={() => (haptic(), setWhy(w.key))}>
                      {w.label}
                    </Option>
                  ))}
                </div>
              </Screen>
            )}

            {step === "echo" && (
              <Screen hero={<Hero mood="happy" />} title={`Got it. You want to ${echo}.`} sub="We'll build your plan around that: the right bettors, in your sport, betting the way you do. A few more taps." cta="Build my plan" onNext={next} />
            )}

            {step === "sport" && (
              <Screen title="Which sport do you bet on most?" sub="We'll find the best bettors there first." cta="Continue" disabled={!sportPicked} onNext={next}>
                <div className="grid grid-cols-3 gap-2">
                  {SPORTS.map((s) => (
                    <button
                      key={s.key}
                      onClick={() => (haptic(), setSport(s.key), setSportPicked(true))}
                      aria-pressed={sportPicked && sport === s.key}
                      className={clsx("press flex aspect-square flex-col items-start justify-between rounded-[22px] p-3 text-left ring-[3px] transition-shadow duration-200", sportPicked && sport === s.key ? "ring-brand-ink" : "ring-transparent")}
                      style={{ background: s.tile, color: s.ink }}
                    >
                      <SportIcon sport={s.key} size={26} />
                      <span className="text-[14px] leading-tight font-semibold">{s.label}</span>
                    </button>
                  ))}
                </div>
                <div className="mt-2">
                  <Option on={sportPicked && sport === null} onClick={() => (haptic(), setSport(null), setSportPicked(true))}>
                    A bit of everything
                  </Option>
                </div>
              </Screen>
            )}

            {step === "timing" && (
              <Screen badge="Almost done" title="When do you usually place your bets?" sub="Pick any. We'll match bettors who bet the same way." cta="Continue" disabled={!timingPicked} onNext={next}>
                <div className="space-y-2">
                  <Option multi on={timingPicked && !timing.length} onClick={() => (haptic(), setTiming([]), setTimingPicked(true))}>
                    Any time, it depends
                  </Option>
                  {TIMINGS.filter((t) => t.key !== "futures").map((t) => (
                    <Option key={t.key} multi on={timing.includes(t.key)} hint={t.hint} onClick={() => (haptic(), setTimingPicked(true), setTiming((l) => (l.includes(t.key) ? l.filter((x) => x !== t.key) : [...l, t.key])))}>
                      {t.label}
                    </Option>
                  ))}
                </div>
              </Screen>
            )}

            {step === "build" && <Build tracked={welcome?.tracked ?? 0} sport={sport} timing={timing} ready={plan !== null} onDone={next} />}

            {step === "plan" && <Plan plan={plan ?? []} sport={sport} followed={followed} onFollow={follow} onNext={next} />}

            {step === "save" && (
              <Screen
                hero={<Hero mood="happy" />}
                title="Don't lose your plan"
                sub={`You picked your goals, ${sport ? sportLabel(sport) : "your sports"} and how you bet${followed ? `, and you follow ${followed}` : ""}. Without an account, all of it is saved in this browser only.`}
                cta="Save my plan"
                onNext={() => finish(true)}
                secondary={{ label: "Not now", onClick: () => finish() }}
              >
                <p className="text-center text-[14px] text-ink-3">Free until {FREE_UNTIL_LABEL}. Takes 10 seconds.</p>
              </Screen>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

/* ── screens ─────────────────────────────────────────────────────────────── */

function Screen({ hero, badge, title, sub, children, cta, disabled, onNext, secondary }: { hero?: React.ReactNode; badge?: string; title: string; sub?: string; children?: React.ReactNode; cta: string; disabled?: boolean; onNext: () => void; secondary?: { label: string; onClick: () => void } }) {
  return (
    <div className="flex flex-1 flex-col">
      {hero}
      <div className={clsx("flex-1 px-5", hero ? "pt-5" : "pt-4")}>
        {badge && <span className="mb-3 inline-block rounded-full bg-lime px-3 py-1 text-[13px] font-semibold text-on-lime">{badge}</span>}
        <h1 className="title text-[28px] leading-[1.1] sm:text-[32px]">{title}</h1>
        {sub && <p className="mt-2 text-[16px] text-ink-2">{sub}</p>}
        {children && <div className="mt-6">{children}</div>}
      </div>
      {cta && (
        <div className="sticky bottom-0 bg-gradient-to-t from-bg via-bg to-bg/0 px-5 pt-6 pb-[max(20px,env(safe-area-inset-bottom))]">
          <Button size="lg" className="w-full" onClick={onNext} disabled={disabled}>
            {cta}
          </Button>
          {secondary && (
            <button onClick={secondary.onClick} className="mt-1 w-full py-3 text-[15px] font-semibold text-ink-3">
              {secondary.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Headspace-style header: the mascot on a colour field with a soft curved edge. */
function Hero({ mood = "calm" }: { mood?: "calm" | "hop" | "happy" }) {
  return (
    <div className="relative h-[200px] shrink-0 overflow-hidden bg-brand sm:h-[220px]">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_20%,rgba(212,255,79,.25),transparent_55%)]" />
      <motion.div className="absolute inset-x-0 top-[max(26px,env(safe-area-inset-top))] flex justify-center" initial={{ y: 20, scale: 0.9 }} animate={{ y: 0, scale: 1 }} transition={mood === "hop" ? { type: "spring", stiffness: 420, damping: 9 } : { type: "spring", stiffness: 260, damping: 16 }}>
        <Mascot size={mood === "happy" ? 120 : 110} animate variant="white" />
      </motion.div>
      <svg className="absolute -bottom-px left-0 w-full text-bg" viewBox="0 0 400 40" preserveAspectRatio="none" height="40" aria-hidden>
        <path d="M0 40V22C90 -6 310 -6 400 22v18Z" fill="currentColor" />
      </svg>
    </div>
  );
}

function Option({ on, multi, hint, onClick, children }: { on: boolean; multi?: boolean; hint?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} role={multi ? "checkbox" : "radio"} aria-checked={on} className={clsx("press flex w-full items-center justify-between gap-3 rounded-[20px] px-5 py-4 text-left ring-2 transition-colors duration-200", on ? "bg-brand-soft ring-brand-ink" : "bg-surface ring-transparent")}>
      <span>
        <span className="block text-[16px] font-semibold">{children}</span>
        {hint && <span className="text-[13px] text-ink-3">{hint}</span>}
      </span>
      <span className={clsx("flex h-6 w-6 shrink-0 items-center justify-center border-2 transition-colors duration-200", multi ? "rounded-[8px]" : "rounded-full", on ? "border-brand-ink bg-brand" : "border-surface-3")}>
        {on && (
          <motion.svg initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 20 }} width="12" height="12" viewBox="0 0 16 16" aria-hidden>
            <path d="M3.5 8.5l3 3 6-7" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </motion.svg>
        )}
      </span>
    </button>
  );
}

/** Screen one is an action, not a question: a real bet from a top bettor arrives; tap it to see who placed it. */
function Aha({ welcome, onNext, onSkip }: { welcome: Welcome | null; onNext: () => void; onSkip: () => void }) {
  const [opened, setOpened] = useState(false);
  const now = useNow();
  const calm = useReducedMotion();
  const { star, alert } = welcome ?? { star: null, alert: null };
  const live = !!(star && alert);
  return (
    <div className="flex flex-1 flex-col">
      <div className="relative shrink-0 overflow-hidden bg-brand px-5 pt-[max(28px,env(safe-area-inset-top))] pb-14">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_10%,rgba(212,255,79,.28),transparent_55%)]" />
        <div className="relative flex items-center justify-center gap-2 text-[14px] font-semibold text-white/90">
          <Mascot size={26} variant="white" /> CopyBet
          <button onClick={onSkip} className="press absolute -top-2 right-0 h-10 rounded-full px-3 text-[15px] font-semibold text-white">
            Skip
          </button>
        </div>
        <div className="relative mt-6 min-h-[132px]">
          {welcome === null ? (
            <div className="skeleton h-[118px] rounded-[24px] opacity-40" />
          ) : live ? (
            <motion.button
              onClick={() => (haptic("success"), setOpened(true))}
              disabled={opened}
              initial={{ y: -80, opacity: 0, scale: 0.96 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              transition={{ type: "spring", stiffness: 300, damping: 24, delay: 0.25 }}
              className="press relative w-full rounded-[24px] bg-white/95 p-4 text-left text-on-lime shadow-[0_24px_48px_-20px_rgba(16,23,58,.55)]"
            >
              {!opened && !calm && <motion.span className="absolute -inset-1 rounded-[28px] ring-2 ring-lime" animate={{ opacity: [0.9, 0, 0.9], scale: [1, 1.04, 1] }} transition={{ repeat: Infinity, duration: 1.6 }} aria-hidden />}
              <div className="flex items-center gap-2 text-[12px] font-semibold text-[#545c80]">
                <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[#1652f0]">
                  <Mascot size={14} variant="white" />
                </span>
                COPYBET <span className="ml-auto font-medium">{now ? timeAgo(Date.parse(alert.placedAt), now) : ""}</span>
              </div>
              <div className="mt-2 text-[15px] font-semibold">🟢 New bet · {star.name}</div>
              <div className="mt-0.5 text-[17px] font-bold">
                {alert.outcome} @ {formatOdds(alert.price)}
              </div>
              <div className="mt-0.5 truncate text-[13px] text-[#545c80]">
                {[leagueLabel(alert.league), alert.market, alert.title].filter(Boolean).join(" · ")} · <span className="money">{formatUsd(alert.usd)}</span> staked
              </div>
            </motion.button>
          ) : (
            <div className="flex justify-center pt-2">
              <Mascot size={120} animate variant="white" />
            </div>
          )}
        </div>
        <svg className="absolute -bottom-px left-0 w-full text-bg" viewBox="0 0 400 40" preserveAspectRatio="none" height="40" aria-hidden>
          <path d="M0 40V22C90 -6 310 -6 400 22v18Z" fill="currentColor" />
        </svg>
      </div>

      <div className="flex-1 px-5 pt-4">
        <AnimatePresence mode="wait" initial={false}>
          {live && !opened ? (
            <motion.div key="ask" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              <h1 className="title text-[30px] leading-[1.1]">A top bettor placed this bet</h1>
              <p className="mt-2 text-[16px] text-ink-2">Tap the bet to see who&apos;s behind it.</p>
            </motion.div>
          ) : live && opened ? (
            <motion.div key="reveal" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
              <div className="flex items-center gap-3">
                <Avatar address={star.address} src={star.profileImage} name={star.name} size={52} />
                <div className="min-w-0">
                  <div className="truncate text-[18px] font-semibold">{star.name}</div>
                  <div className="text-[14px] text-ink-3">{star.bets.toLocaleString("en-US")} settled bets in the last 30 days</div>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2">
                <Stat label="Profit" value={<Roll to={star.profit} format={(n) => formatUsd(n)} />} tone="win" money />
                <Stat label="Return" value={<Roll to={star.roi} format={(n) => formatPct(n)} />} />
                <Stat label="Win rate" value={<Roll to={star.winRate} format={(n) => `${Math.round(n)}%`} />} />
              </div>
              <h1 className="title mt-6 text-[26px] leading-[1.15]">That&apos;s CopyBet.</h1>
              <p className="mt-2 text-[16px] text-ink-2">Real money, settled bets on Polymarket. Follow bettors like this and every new bet they place shows up in your Portfolio.</p>
            </motion.div>
          ) : (
            <motion.div key="plain" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <h1 className="title text-[30px] leading-[1.1]">Bet like the best</h1>
              <p className="mt-2 text-[16px] text-ink-2">See the real record of Polymarket&apos;s best sports bettors, and every new bet they place.</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="sticky bottom-0 bg-gradient-to-t from-bg via-bg to-bg/0 px-5 pt-6 pb-[max(20px,env(safe-area-inset-bottom))]">
        <Button size="lg" className="w-full" onClick={onNext} disabled={welcome === null || (live && !opened)}>
          {live && !opened ? "Tap the bet above" : "Find my bettors"}
        </Button>
      </div>
    </div>
  );
}

function Stat({ label, value, tone, money }: { label: string; value: React.ReactNode; tone?: "win"; money?: boolean }) {
  return (
    <div className="rounded-[18px] bg-surface p-3">
      <div className="text-[12px] font-medium text-ink-3">{label}</div>
      <div className={clsx("num mt-0.5 text-[18px] font-semibold", tone === "win" && "text-win", money && "money")}>{value}</div>
    </div>
  );
}

/** Labor illusion, honestly: these are the real steps, and the plan really is loading meanwhile. */
function Build({ tracked, sport, timing, ready, onDone }: { tracked: number; sport: SportKey | null; timing: TimingKey[]; ready: boolean; onDone: () => void }) {
  const calm = useReducedMotion();
  const lines = [
    tracked ? `Reading ${tracked.toLocaleString("en-US")} bettors' records` : "Reading every bettor's record",
    `Ranking ${sport ? sportLabel(sport) : "all"} bettors by real profit`,
    "Leaving out accounts that bet both sides",
    timing.length ? `Matching bettors who bet ${timing.map((t) => TIMINGS.find((x) => x.key === t)?.label.toLowerCase()).join(" or ")}` : "Matching bettors to how you bet",
  ];
  const [pct, setPct] = useState(0);
  const readyRef = useRef(ready);
  useEffect(() => {
    readyRef.current = ready;
  }, [ready]);
  useEffect(() => {
    // speeds up toward the end and never sits at 99%: it waits below 85% only if the plan isn't back yet
    let v = 0;
    let raf = 0;
    let last = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(64, t - last);
      last = t;
      const cap = readyRef.current ? 100 : 85;
      const speed = 0.012 + (v / 100) * 0.05; // %/ms, faster as it goes
      v = Math.min(cap, v + speed * dt * (readyRef.current && v >= 85 ? 3 : 1));
      setPct(v);
      if (v >= 100) {
        haptic("success");
        setTimeout(onDone, 350);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const done = Math.floor((pct / 100) * lines.length + 0.15);
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 pb-16 text-center">
      <motion.div animate={{ rotate: [0, -6, 6, 0] }} transition={{ repeat: Infinity, duration: 1.4 }}>
        <Mascot size={96} animate />
      </motion.div>
      <h1 className="title mt-6 text-[28px]">Building your plan</h1>
      <div className="num mt-2 text-[44px] font-semibold text-brand-ink">{Math.round(pct)}%</div>
      <div className="mt-4 h-2.5 w-full max-w-[340px] overflow-hidden rounded-full bg-surface-2">
        <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
      </div>
      <ul className="mt-8 w-full max-w-[340px] space-y-3 text-left">
        {lines.map((l, i) => (
          <motion.li key={l} initial={{ opacity: 0, x: -8 }} animate={{ opacity: i <= done ? 1 : 0.35, x: 0 }} transition={{ delay: i * 0.08, duration: 0.2 }} className="flex items-center gap-3 text-[15px]">
            <span className={clsx("flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors duration-200", i < done ? "bg-win text-white" : "bg-surface-2")}>
              {i < done ? "✓" : i === done ? <motion.span className="h-2 w-2 rounded-full bg-brand" animate={calm ? {} : { opacity: [1, 0.3, 1] }} transition={{ repeat: Infinity, duration: 0.8 }} /> : null}
            </span>
            {l}
          </motion.li>
        ))}
      </ul>
      {pct >= 85 && !ready && <p className="mt-6 text-[14px] text-ink-3">Polymarket is a little slow right now. Almost there.</p>}
    </div>
  );
}

/** The plan: their top bettors, in full. Following the first is the commitment. */
function Plan({ plan, sport, followed, onFollow, onNext }: { plan: BettorRowData[]; sport: SportKey | null; followed: string | null; onFollow: (b: BettorRowData) => Promise<boolean>; onNext: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const top = plan[0];
  const follow = async () => {
    if (!top) return;
    setBusy(true);
    setError(null);
    const ok = await onFollow(top);
    setBusy(false);
    if (!ok) return setError(navigator.onLine ? `Our server didn't save the follow, so you're not following ${top.name} yet. Tap the button again.` : `You're offline, so ${top.name} wasn't followed yet. Reconnect, then tap the button again.`);
    setTimeout(onNext, 1300);
  };
  return (
    <div className="flex flex-1 flex-col">
      <div className="relative flex-1 px-5 pt-4">
        <span className="inline-block rounded-full bg-lime px-3 py-1 text-[13px] font-semibold text-on-lime">Your plan is ready</span>
        <h1 className="title mt-3 text-[28px] leading-[1.1]">{top ? `Your top ${sport ? sportLabel(sport) : ""} bettors this month` : "Your plan is ready"}</h1>
        <p className="mt-2 text-[16px] text-ink-2">{top ? "Ranked by real profit on settled bets, matched to how you bet." : "Not many bettors match all of your picks this month, so we'll show you the closest ones in the app."}</p>
        <div className="mt-6 space-y-2">
          {plan.map((b, i) => (
            <div key={b.address} className="relative overflow-hidden rounded-[24px] bg-surface p-4">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <Avatar address={b.address} src={b.profileImage} name={b.name} size={48} />
                  <span className="num absolute -bottom-1 -left-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-ink px-1.5 text-[11px] font-bold text-bg ring-2 ring-surface">{i + 1}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[17px] font-semibold">{b.name}</div>
                  <div className="text-[13px] text-ink-3">
                    {b.bets} bets · {Math.round(b.winRate)}% won
                  </div>
                </div>
                <div className="text-right">
                  <div className="num money text-[17px] font-semibold text-win">{formatUsd(b.profit)}</div>
                  <div className="num text-[13px] text-ink-3">{formatPct(b.roi)} return</div>
                </div>
              </div>
            </div>
          ))}
        </div>
        {followed && (
          <div className="pointer-events-none absolute inset-x-0 top-40 flex justify-center">
            <Confetti />
          </div>
        )}
        <ErrorNote error={error} className="mt-4" />
      </div>
      <div className="sticky bottom-0 bg-gradient-to-t from-bg via-bg to-bg/0 px-5 pt-6 pb-[max(20px,env(safe-area-inset-bottom))]">
        {top && !followed ? (
          <>
            <Button size="lg" className="w-full" onClick={follow} disabled={busy}>
              Follow {top.name}
            </Button>
            <button onClick={onNext} className="mt-1 w-full py-3 text-[15px] font-semibold text-ink-3">
              I&apos;ll choose later
            </button>
          </>
        ) : followed ? (
          <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex h-[60px] items-center justify-center gap-2 rounded-full bg-lime text-[18px] font-semibold text-on-lime">
            ✓ Following {followed}
          </motion.div>
        ) : (
          <Button size="lg" className="w-full" onClick={onNext}>
            Continue
          </Button>
        )}
      </div>
    </div>
  );
}

/** Counts up once, smoothly, to a real number. */
function Roll({ to, format }: { to: number; format: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      node.textContent = format(to);
      return;
    }
    const c = animate(0, to, { duration: 0.9, ease: [0.22, 1, 0.36, 1], onUpdate: (v) => (node.textContent = format(v)) });
    return () => c.stop();
  }, [to, format]);
  return <span ref={ref}>{format(0)}</span>;
}
