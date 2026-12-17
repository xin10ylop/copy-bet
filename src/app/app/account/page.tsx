"use client";
import Link from "next/link";
import { useMe } from "@/components/app/MeProvider";
import { Toggle } from "@/components/app/FilterPanel";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/Button";
import { EyeIcon, usePrivateMode } from "@/components/Feel";
import { FREE_UNTIL_LABEL } from "@/lib/plan";
import { haptic } from "@/lib/client/feel";

export default function AccountPage() {
  const { me, signIn, signOut } = useMe();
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
              <div className="truncate text-[14px] text-ink-3">{me?.user?.email ?? "Signed in"}</div>
            </div>
            <button onClick={signOut} className="press shrink-0 rounded-full bg-surface-2 px-4 py-2 text-[14px] font-semibold text-ink-2">
              Sign out
            </button>
          </div>
        ) : (
          <>
            <div className="text-[17px] font-semibold">Sign in</div>
            <p className="mt-1 text-[15px] text-ink-2">Optional. Every game and every bettor&apos;s record is open without an account.</p>
            <Button className="mt-4 w-full" size="lg" onClick={() => signIn()}>
              Sign in
            </Button>
          </>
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

      {/* Free */}
      <section className="mt-3 overflow-hidden rounded-[28px] bg-brand p-6 text-white shadow-[0_24px_48px_-28px_rgba(22,82,240,.6)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="title text-[22px]">Everything&apos;s free</div>
          <span className="rounded-full bg-lime px-3 py-1 text-[13px] font-semibold text-on-lime">Until {FREE_UNTIL_LABEL}</span>
        </div>
        <ul className="mt-5 space-y-2.5 text-[16px]">
          {["Every live and upcoming game", "Every bet the top bettors hold on it", "Their records by sport, 7 days to all time"].map((t) => (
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
