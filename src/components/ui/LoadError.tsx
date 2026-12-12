"use client";
import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";

/**
 * Shown when data couldn't load (after automatic retries). Never a dead end: it says what happened and why,
 * offers one next step, and retries by itself when the connection comes back.
 */
export function LoadError({ message, onRetry, compact = false, retryable = true }: { message: string; onRetry: () => void; compact?: boolean; retryable?: boolean }) {
  useEffect(() => {
    if (!retryable) return;
    window.addEventListener("online", onRetry);
    return () => window.removeEventListener("online", onRetry);
  }, [onRetry, retryable]);
  if (compact)
    return (
      <button onClick={onRetry} className="press mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-surface text-[15px] font-semibold text-ink-2">
        The next bettors didn&apos;t load · <span className="text-brand-ink">Try again</span>
      </button>
    );
  // Nothing to retry (a bad link, an account with no bets): say so and send them somewhere useful.
  if (!retryable)
    return (
      <div role="alert" className="rounded-[28px] bg-surface p-8 text-center">
        <div className="title text-[22px]">No bettor here</div>
        <p className="mx-auto mt-2 max-w-[360px] text-[15px] text-ink-2">{message}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <ButtonLink href="/app/discover">Go to Discover</ButtonLink>
          <ButtonLink href="/app/search" variant="soft">
            Search
          </ButtonLink>
        </div>
      </div>
    );
  return (
    <div role="alert" className="rounded-[28px] bg-surface p-8 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-[26px]" aria-hidden>
        📡
      </div>
      <div className="title mt-4 text-[22px]">This didn&apos;t load</div>
      <p className="mx-auto mt-2 max-w-[360px] text-[15px] text-ink-2">{message}</p>
      <Button variant="soft" className="mt-5" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
