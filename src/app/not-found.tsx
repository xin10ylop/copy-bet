import { ButtonLink } from "@/components/ui/Button";

export const metadata = { title: "Page not found · CopyBet" };

export default function NotFound() {
  return (
    <main className="app-theme flex min-h-dvh items-center justify-center bg-bg px-6 text-center text-ink">
      <div className="max-w-[380px]">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-surface text-[28px]" aria-hidden>
          🧭
        </div>
        <h1 className="title mt-5 text-[26px]">This page isn&apos;t here</h1>
        <p className="mt-2 text-[16px] text-ink-2">The link may be old or have a typo in it, so there&apos;s nothing to show. Head to Games to see today&apos;s games and who&apos;s betting on them.</p>
        <ButtonLink href="/app" size="lg" className="mt-6 w-full">
          See today&apos;s games
        </ButtonLink>
      </div>
    </main>
  );
}
