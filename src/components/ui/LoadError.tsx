"use client";
import { Button } from "@/components/ui/Button";

/** Shown when data couldn't load (after automatic retries). Never leave a skeleton spinning forever. */
export function LoadError({ message, onRetry, compact = false }: { message: string; onRetry: () => void; compact?: boolean }) {
  if (compact)
    return (
      <button onClick={onRetry} className="press mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-surface text-[15px] font-semibold text-ink-2">
        Couldn&apos;t load more · <span className="text-brand">Try again</span>
      </button>
    );
  return (
    <div className="rounded-[28px] bg-surface p-8 text-center">
      <div className="title text-[22px]">Couldn&apos;t load</div>
      <p className="mt-2 text-[15px] text-ink-2">{message}</p>
      <Button variant="soft" className="mt-5" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
