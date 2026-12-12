"use client";
import Link from "next/link";
import clsx from "clsx";
import { useMe } from "@/components/app/MeProvider";
import { TelegramIcon } from "@/components/app/FollowSheet";
import { Toggle } from "@/components/app/FilterPanel";
import { Logo } from "@/components/Logo";
import { ButtonLink, Button } from "@/components/ui/Button";
import { EyeIcon, usePrivateMode } from "@/components/Feel";
import { FREE_UNTIL_LABEL } from "@/lib/plan";
import { haptic } from "@/lib/client/feel";

export default function AccountPage() {
  const { me, signIn, signOut } = useMe();
  const tg = me?.user?.telegram;
  const signedIn = !!me?.user?.signedIn;
  const [hidden, toggleHidden] = usePrivateMode();
  return (
    <div>
      <h1 className="display pt-6 text-[40px] sm:text-[48px]">Account</h1>

      {/* Sign-in */}
      <section className="mt-6 rounded-[28px] bg-surface p-5">
        {signedIn ? (
          <div className="flex items-center gap-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-[22px] font-semibold text-brand-ink uppercase">{me?.user?.email?.charAt(0) ?? "✓"}</span>
            <div className="min-w-0 flex-1">
              <div className="text-[17px] font-semibold">Signed in</div>
              <div className="truncate text-[14px] text-ink-3">{me?.user?.email ?? "Your follows are saved"}</div>
            </div>
            <button onClick={signOut} className="press shrink-0 rounded-full bg-surface-2 px-4 py-2 text-[14px] font-semibold text-ink-2">
              Sign out
            </button>
          </div>
        ) : (
          <>
            <div className="text-[17px] font-semibold">Keep your bettors on every device</div>
            <p className="mt-1 text-[15px] text-ink-2">Right now, who you follow is saved in this browser only. Sign in and it&apos;s saved to your account, on any device.</p>
            <Button className="mt-4 w-full" size="lg" onClick={() => signIn()}>
              Sign in
            </Button>
          </>
        )}
      </section>

      {/* Phone alerts: Telegram once it's switched on, "coming soon" until then */}
      <section className="mt-3 overflow-hidden rounded-[28px] bg-surface">
        <div className="flex items-center gap-4 p-5">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#2AABEE] text-white">
            <TelegramIcon size={28} />
          </span>
          <div className="flex-1">
            <div className="text-[17px] font-semibold">Phone alerts</div>
            <div className={clsx("text-[14px] font-medium", tg ? "text-win" : "text-ink-3")}>
              {tg ? `On, in Telegram${tg.username ? ` as @${tg.username}` : tg.name ? ` as ${tg.name}` : ""}` : me?.user?.telegramLink ? "Off" : "Coming soon"}
            </div>
          </div>
        </div>
        {!tg && (
          <div className="border-t border-line p-5">
            {me?.user?.telegramLink ? (
              <>
                <ol className="space-y-2 text-[15px] text-ink-2">
                  <li>1. Tap the button. Telegram opens.</li>
                  <li>2. Press Start.</li>
                  <li>3. That&apos;s it. New bets from your Portfolio arrive there too.</li>
                </ol>
                <a href={me.user.telegramLink} target="_blank" rel="noreferrer" onClick={() => haptic()} className="press mt-5 flex h-14 w-full items-center justify-center gap-2 rounded-full bg-[#2AABEE] text-[17px] font-semibold text-white shadow-[0_10px_24px_-10px_rgba(42,171,238,.6)]">
                  <TelegramIcon /> Yes, send me their bets
                </a>
              </>
            ) : (
              <>
                <p className="text-[15px] text-ink-2">We&apos;re finishing phone alerts. Until they&apos;re ready, every new bet from the bettors you follow shows up in your Portfolio as they place it.</p>
                <ButtonLink href={me?.follows.length ? "/app/portfolio" : "/app/discover"} variant="soft" className="mt-4 w-full">
                  {me?.follows.length ? "Open Portfolio" : "Find a bettor to follow"}
                </ButtonLink>
              </>
            )}
          </div>
        )}
      </section>

      {/* Privacy */}
      <button role="switch" aria-checked={hidden} onClick={() => (haptic(), toggleHidden())} className="press mt-3 flex w-full items-center gap-4 rounded-[28px] bg-surface p-5 text-left">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-surface-2 text-ink-2">
          <EyeIcon off={hidden} size={26} />
        </span>
        <span className="flex-1">
          <span className="block text-[17px] font-semibold">Hide amounts</span>
          <span className="text-[14px] text-ink-3">Hide every dollar figure, for when someone&apos;s looking over your shoulder</span>
        </span>
        <Toggle on={hidden} />
      </button>

      <Link href="/app/discover?intro=1" className="press mt-3 flex w-full items-center gap-4 rounded-[28px] bg-surface p-5 text-left">
        <span className="flex-1">
          <span className="block text-[17px] font-semibold">Replay the intro</span>
          <span className="text-[14px] text-ink-3">The quick tour and plan you saw on your first visit</span>
        </span>
        <span aria-hidden className="text-[20px] text-ink-3">›</span>
      </Link>

      {/* Free */}
      <section className="mt-3 overflow-hidden rounded-[28px] bg-brand p-6 text-white shadow-[0_24px_48px_-28px_rgba(22,82,240,.6)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="title text-[22px]">Everything&apos;s free</div>
          <span className="rounded-full bg-lime px-3 py-1 text-[13px] font-semibold text-on-lime">Until {FREE_UNTIL_LABEL}</span>
        </div>
        <ul className="mt-5 space-y-2.5 text-[16px]">
          {["Their new bets, live in your Portfolio", "Follow as many bettors as you like", "Pick exactly which of their bets you see", "Saved searches"].map((t) => (
            <li key={t} className="flex gap-3">
              <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-lime">
                <svg width="10" height="10" viewBox="0 0 16 16" aria-hidden>
                  <path d="M3.5 8.5l3 3 6-7" stroke="#10173a" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              {t}
            </li>
          ))}
        </ul>
        <p className="mt-5 text-[15px] text-white/90">We&apos;re a small team building this with you. No card, nothing to cancel. Before anything changes, we&apos;ll tell you here first.</p>
      </section>

      {/* Install */}
      <section className="mt-3 rounded-[28px] bg-surface p-5">
        <div className="text-[17px] font-semibold">Put CopyBet on your home screen</div>
        <p className="mt-1 text-[15px] text-ink-2">iPhone: tap Share, then &quot;Add to Home Screen&quot;. Android: tap ⋮, then &quot;Install app&quot;. It opens full screen, like an app.</p>
      </section>

      <section className="mt-3 rounded-[28px] bg-surface p-5">
        <Link href="/" aria-label="CopyBet home" className="press inline-flex min-h-11 items-center">
          <Logo size={26} />
        </Link>
        <p className="mt-3 text-[13px] leading-relaxed text-ink-3">
          For informational purposes. Records come from real, settled bets placed with real money. Past results don&apos;t guarantee future results. Only bet what you can afford to lose, where it&apos;s legal for you. 18+. Please gamble responsibly.
        </p>
      </section>
    </div>
  );
}
