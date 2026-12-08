"use client";
import { useEffect } from "react";
import { Button } from "@/components/ui/Button";

/** Something broke on a screen inside the app. Say so plainly and offer one way forward. */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div role="alert" className="pt-24 text-center">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-surface text-[28px]" aria-hidden>
        🧩
      </div>
      <h1 className="title mt-5 text-[26px]">This screen hit a snag</h1>
      <p className="mx-auto mt-2 max-w-[360px] text-[16px] text-ink-2">Something on our side stopped it from showing. Your follows and settings are safe. Tap Try again to reload it.</p>
      <Button size="lg" className="mt-6" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}
