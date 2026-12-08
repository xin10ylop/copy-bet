"use client";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import clsx from "clsx";
import { Sheet } from "../ui/Sheet";
import { Button } from "../ui/Button";
import { Confetti } from "../ui/Confetti";
import { haptic } from "@/lib/client/feel";
import { Chip } from "../ui/Chip";
import { Toggle } from "./FilterPanel";
import { SportIcon } from "../SportIcon";
import { Avatar } from "../ui/Avatar";
import { useMe, type FollowInfo } from "./MeProvider";
import { TIMINGS, type BettorFilter, type TimingKey, formatUsd } from "@/lib/filters";
import { SPORTS, sportLabel } from "@/lib/sports";
import { ButtonLink } from "../ui/Button";
import { ErrorNote } from "../ui/ErrorNote";

const SIZES = [0, 100, 500, 1000, 5000, 10000];

interface Props {
  open: boolean;
  onClose: () => void;
  bettor: { address: string; name: string; profileImage: string | null };
  /** Sports this bettor actually bets on, most frequent first. */
  bettorSports: string[];
  filter: BettorFilter;
  existing: FollowInfo | null;
}

/**
 * "Which of their bets do you want?" — everything, or only bets matching rules.
 * Rules start pre-ticked from the user's current filter; tap a chip to remove it.
 */
export function FollowSheet(props: Props) {
  return <Sheet open={props.open} onClose={props.onClose}>{props.open && <FollowFlow {...props} />}</Sheet>;
}

function FollowFlow({ onClose, bettor, bettorSports, filter, existing }: Props) {
  const { me, refresh, patchFollows, signIn } = useMe();
  const fromFilter = filter.sports.length > 0 || filter.timing.length > 0;
  const [mode, setMode] = useState<"all" | "custom">(existing?.mode ?? (fromFilter ? "custom" : "all"));
  const [sports, setSports] = useState<string[]>(existing?.mode === "custom" ? existing.sports : filter.sports.length ? [...filter.sports] : []);
  const [timing, setTiming] = useState<TimingKey[]>(existing?.mode === "custom" ? (existing.timing as TimingKey[]) : [...filter.timing]);
  const [minSize, setMinSize] = useState(existing?.minSize ?? 0);
  const [includeSells, setIncludeSells] = useState(existing?.includeSells ?? false);
  const [step, setStep] = useState<"rules" | "telegram" | "done">("rules");
  const [error, setError] = useState<string | null>(null);
  // the first follow is the app's biggest moment: it gets the confetti
  const [first] = useState(() => !existing && (me?.follows.length ?? 0) === 0);

  // The same sports as everywhere else in the app, the ones this bettor actually bets on first.
  const known = SPORTS.map((x) => x.key as string);
  const sportOptions = [...new Set([...bettorSports.filter((x) => known.includes(x)), ...known, ...sports])];
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const customEmpty = mode === "custom" && !sports.length && !timing.length && !minSize;

  // Optimistic: the follow shows up everywhere at once and the next screen slides in; the server catches up.
  // If it fails, we come back to this screen with every choice still ticked and say what to do.
  const save = async () => {
    haptic("success");
    setError(null);
    const finalMode = customEmpty ? "all" : mode;
    const optimistic: FollowInfo = {
      address: bettor.address.toLowerCase(),
      name: bettor.name,
      profileImage: bettor.profileImage,
      mode: finalMode,
      sports: finalMode === "custom" ? sports : [],
      timing: finalMode === "custom" ? timing : [],
      minSize: finalMode === "custom" ? minSize : 0,
      includeSells,
      mutedUntil: existing?.mutedUntil ?? null,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    const before = me?.follows ?? [];
    patchFollows((list) => [optimistic, ...list.filter((f) => f.address !== optimistic.address)]);
    setStep(!existing && me?.user?.telegramLink && !me.user.telegram ? "telegram" : "done");
    try {
      const r = await fetch("/api/follow", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: bettor.address, mode: finalMode, sports, timing, minSize, includeSells }), signal: AbortSignal.timeout(45_000) });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error);
      refresh();
    } catch (e) {
      patchFollows(() => before);
      haptic("warn");
      setStep("rules");
      setError(
        !navigator.onLine
          ? `You went offline, so ${bettor.name} wasn't followed yet. Your choices are still here: reconnect, then tap the button again.`
          : (e as Error).message || `Our server didn't save this follow, so you're not following ${bettor.name} yet. Your choices are still here: tap the button again.`,
      );
    }
  };

  /** After the first win, ask them to keep it (sign-in comes late, as a sheet, never up front). */
  const close = () => {
    onClose();
    if (first && !me?.user?.signedIn) setTimeout(() => signIn({ title: `Don't lose ${bettor.name}`, sub: "Sign in so who you follow is saved to your account, here and on any other device." }), 450);
  };

  const unfollow = async () => {
    haptic();
    const before = me?.follows ?? [];
    patchFollows((list) => list.filter((f) => f.address !== bettor.address.toLowerCase()));
    onClose();
    const r = await fetch(`/api/follow?address=${bettor.address}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) patchFollows(() => before);
    refresh();
  };

  return (
    <AnimatePresence mode="wait" initial={false}>
      {step === "rules" && (
        <motion.div key="rules" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.2 }}>
          <div className="flex items-center gap-3 pt-2 pb-5">
            <Avatar address={bettor.address} src={bettor.profileImage} name={bettor.name} size={44} />
            <div>
              <div className="title text-[22px] leading-tight">{existing ? "Edit" : "Follow"} {bettor.name}</div>
              <div className="text-[14px] text-ink-3">Which of their bets do you want?</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["all", "Everything", "Every bet they place"],
                ["custom", "Only some", "Bets that match my rules"],
              ] as const
            ).map(([k, t, s]) => (
              <button key={k} onClick={() => setMode(k)} className={clsx("press rounded-[22px] p-4 text-left ring-2 transition-colors", mode === k ? "bg-brand-soft ring-brand-ink" : "bg-surface ring-transparent")}>
                <div className="flex items-center justify-between">
                  <span className="text-[16px] font-semibold">{t}</span>
                  <span className={clsx("flex h-5 w-5 items-center justify-center rounded-full border-2", mode === k ? "border-brand-ink bg-brand" : "border-surface-3")}>{mode === k && <span className="h-2 w-2 rounded-full bg-white" />}</span>
                </div>
                <div className="mt-1 text-[13px] text-ink-2">{s}</div>
              </button>
            ))}
          </div>

          <AnimatePresence initial={false}>
            {mode === "custom" && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden">
                <div className="space-y-6 pt-6">
                  {fromFilter && !existing && <p className="rounded-2xl bg-surface-2 px-4 py-3 text-[14px] text-ink-2">We ticked the rules from your filter. Tap any to remove it.</p>}
                  <Group title="Sports" hint={sports.length ? undefined : "All their sports"}>
                    <div className="flex flex-wrap gap-2">
                      {sportOptions.map((s) => (
                        <Chip key={s} selected={sports.includes(s)} removable onClick={() => setSports(toggle(sports, s))}>
                          <SportIcon sport={s} size={16} />
                          {sportLabel(s)}
                        </Chip>
                      ))}
                    </div>
                  </Group>
                  <Group title="When they bet" hint={timing.length ? undefined : "Any time"}>
                    <div className="flex flex-wrap gap-2">
                      {TIMINGS.map((t) => (
                        <Chip key={t.key} selected={timing.includes(t.key)} removable onClick={() => setTiming(toggle(timing, t.key))}>
                          {t.label}
                        </Chip>
                      ))}
                    </div>
                  </Group>
                  <Group title="Minimum bet size">
                    <div className="no-scrollbar -mx-6 flex gap-2 overflow-x-auto px-6">
                      {SIZES.map((v) => (
                        <Chip key={v} selected={minSize === v} onClick={() => setMinSize(v)}>
                          {v === 0 ? "Any size" : `${formatUsd(v)}+`}
                        </Chip>
                      ))}
                    </div>
                  </Group>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <button role="switch" aria-checked={includeSells} onClick={() => setIncludeSells(!includeSells)} className="press mt-6 flex w-full items-center justify-between rounded-[20px] bg-surface p-4 text-left">
            <span>
              <span className="block text-[15px] font-semibold">Also show when they cash out early</span>
              <span className="text-[13px] text-ink-3">On Polymarket they can sell a bet before the game ends</span>
            </span>
            <Toggle on={includeSells} />
          </button>

          <div className="sticky bottom-0 -mx-6 mt-6 bg-gradient-to-t from-bg via-bg to-bg/0 px-6 pt-4 pb-2">
            <ErrorNote error={error} className="mb-3" />
            <Button size="lg" className="w-full" onClick={save}>
              {existing ? "Save" : mode === "all" || customEmpty ? "Follow every bet" : "Follow these bets"}
            </Button>
            {existing && (
              <button onClick={unfollow} className="mt-3 w-full py-2 text-[15px] font-semibold text-loss">
                Unfollow
              </button>
            )}
          </div>
        </motion.div>
      )}

      {step === "telegram" && (
        <motion.div key="tg" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="pt-4 pb-2 text-center">
          <Burst big={first} />
          <h3 className="title mt-5 text-[26px]">{first ? "Your first bettor!" : `Following ${bettor.name}`}</h3>
          <p className="mx-auto mt-2 max-w-[340px] text-[16px] text-ink-2">Want {bettor.name}&apos;s next bet on your phone too? Telegram sends it with the pick and the odds.</p>
          <a
            href={me?.user?.telegramLink ?? undefined}
            target="_blank"
            rel="noreferrer"
            onClick={() => haptic()}
            className="press mt-6 flex h-[60px] w-full items-center justify-center gap-2 rounded-full bg-[#2AABEE] text-[18px] font-semibold text-white shadow-[0_12px_28px_-12px_rgba(42,171,238,.7)]"
          >
            <TelegramIcon /> Yes, send me their bets
          </a>
          <button onClick={close} className="mt-3 w-full py-2 text-[15px] font-semibold text-ink-3">
            Not now
          </button>
        </motion.div>
      )}

      {step === "done" && (
        <motion.div key="done" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="pt-4 pb-2 text-center">
          <Burst big={first} />
          <h3 className="title mt-5 text-[26px]">{existing ? "Saved" : first ? "Your first bettor!" : `Following ${bettor.name}`}</h3>
          <p className="mx-auto mt-2 max-w-[340px] text-[16px] text-ink-2">
            {bettor.name}&apos;s {mode === "all" || customEmpty ? "new bets" : "matching bets"} show up in your Portfolio as they place them.
            {me?.user?.telegram ? " Telegram gets them too." : " Phone alerts are coming soon."}
          </p>
          <ButtonLink href="/app/portfolio" size="lg" className="mt-6 w-full" onClick={close}>
            Open Portfolio
          </ButtonLink>
          <button onClick={close} className="mt-3 w-full py-2 text-[15px] font-semibold text-ink-3">
            Keep browsing
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Group({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2.5 flex items-baseline justify-between">
        <span className="text-[15px] font-semibold">{title}</span>
        {hint && <span className="text-[13px] text-ink-3">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function Burst({ big = false }: { big?: boolean }) {
  return (
    <div className="relative mx-auto w-fit">
      {big && <Confetti />}
      <motion.div initial={{ scale: 0.4, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 14 }} className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-lime">
      <svg width="34" height="34" viewBox="0 0 16 16" aria-hidden>
        <motion.path d="M3.5 8.5l3 3 6-7" stroke="#10173a" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.2, duration: 0.4 }} />
      </svg>
      </motion.div>
    </div>
  );
}

export function TelegramIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path fill="currentColor" d="M21.9 4.3 18.6 19.9c-.2 1.1-.9 1.4-1.8.9l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.4-5.1 9.3-8.4c.4-.4-.1-.6-.6-.2L6 13.4 1.1 11.9c-1.1-.3-1.1-1.1.2-1.6L20.5 2.9c.9-.3 1.7.2 1.4 1.4Z" />
    </svg>
  );
}
