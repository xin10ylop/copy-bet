"use client";
import { useEffect } from "react";
import { Button } from "@/components/ui/Button";

/**
 * Shown when data couldn't load (after automatic retries). Never a dead end: it says what happened and why,
 * offers one next step, and retries by itself when the connection comes back.
 */
export function LoadError({ message, onRetry, compact = false }: { message: string; onRetry: () => void; compact?: boolean }) {
  useEffect(() => {
    window.addEventListener("online", onRetry);
    return () => window.removeEventListener("online", onRetry);
  }, [onRetry]);
  if (compact)
    return (
      <button onClick={onRetry} className="press mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-surface text-[15px] font-semibold text-ink-2">
        The next bettors didn&apos;t load · <span className="text-brand-ink">Try again</span>
      </button>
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
