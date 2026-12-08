"use client";
import "./globals.css";

/** Last resort when the whole app fails to render. Plain HTML, one way forward. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh items-center justify-center bg-bg px-6 text-center text-ink">
        <div className="max-w-[380px]">
          <h1 className="title text-[26px]">CopyBet didn&apos;t start</h1>
          <p className="mt-2 text-[16px] text-ink-2">Something on our side stopped the app from loading. Nothing you did caused it. Tap Reload to start it again.</p>
          <button onClick={retry} className="press mt-6 h-[60px] w-full rounded-full bg-brand text-[18px] font-semibold text-white">
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
