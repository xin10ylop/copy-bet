"use client";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { linkAccount, NEXT_KEY, supabase } from "@/lib/client/supabase";
import { ButtonLink } from "@/components/ui/Button";
import { SlowHint } from "@/components/ui/Delayed";

/** Where Google, Apple and email links land. Finishes sign-in, then goes back to where the person was. */
export function Callback() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const go = () => {
      let next = "/app";
      try {
        next = localStorage.getItem(NEXT_KEY) || "/app";
        localStorage.removeItem(NEXT_KEY);
      } catch {}
      location.replace(next.startsWith("/") && !next.startsWith("//") ? next : "/app");
    };
    const params = new URLSearchParams(location.hash.slice(1) || location.search);
    const failure = params.get("error_description") ?? params.get("error");
    if (failure) {
      const expired = /expired|invalid/i.test(failure);
      const cancelled = /denied|cancel/i.test(failure);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reading the result of the redirect
      return setError(
        expired
          ? "This sign-in link has already been used or is too old, so it can't sign you in. Ask for a new one and tap it within the hour."
          : cancelled
            ? "Sign-in was stopped before it finished, so you're not signed in yet. Try again whenever you're ready."
            : "The sign-in service didn't finish signing you in. Try again in a minute.",
      );
    }
    let done = false;
    let stop = () => {};
    const finish = async (token: string) => {
      if (done) return;
      done = true;
      const r = await linkAccount(token);
      if (r.ok) go();
      else setError(r.error);
    };
    const t = setTimeout(() => !done && setError("We didn't get your sign-in details back, so you're not signed in yet. Go back to CopyBet and sign in again."), 15_000);
    supabase().then((sb) => {
      if (!sb) {
        done = true;
        return setError("Sign-in isn't switched on for this site yet, so we couldn't finish. Try again later today.");
      }
      const { data } = sb.auth.onAuthStateChange((_e, session) => session && finish(session.access_token));
      stop = () => data.subscription.unsubscribe();
      sb.auth.getSession().then(({ data: d }) => d.session && finish(d.session.access_token));
    });
    return () => {
      stop();
      clearTimeout(t);
    };
  }, []);

  return (
    <main className="app-theme flex min-h-dvh items-center justify-center bg-bg px-6 text-ink">
      {error ? (
        <div className="w-full max-w-[380px] text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-surface-2 text-[28px]" aria-hidden>
            🔑
          </div>
          <h1 className="title mt-5 text-[26px]">Not signed in yet</h1>
          <p role="alert" className="mt-2 text-[16px] text-ink-2">
            {error}
          </p>
          <ButtonLink href="/app?signin=1" size="lg" className="mt-6 w-full">
            Sign in again
          </ButtonLink>
        </div>
      ) : (
        <div className="text-center">
          <motion.div className="mx-auto h-12 w-12 rounded-full border-4 border-brand-soft border-t-brand" animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 0.8, ease: "linear" }} />
          <p className="mt-5 text-[17px] font-semibold">Signing you in…</p>
          <SlowHint text="Saving who you follow to your account. Almost there." />
        </div>
      )}
    </main>
  );
}
