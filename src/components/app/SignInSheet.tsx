"use client";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Sheet } from "../ui/Sheet";
import { Button } from "../ui/Button";
import { authErrorMessage, enabledProviders, linkAccount, NEXT_KEY, supabase, type Provider } from "@/lib/client/supabase";
import { haptic } from "@/lib/client/feel";
import { FREE_UNTIL_LABEL } from "@/lib/plan";

export interface SignInReason {
  title: string;
  sub: string;
}

export const DEFAULT_REASON: SignInReason = { title: "Keep your bettors on every device", sub: "Sign in so who you follow and your alerts are saved, on this phone and any other." };

const DRAFT = "cb_signin_email";
const RESEND_SECONDS = 60;

/**
 * Asked late, never up front: after the first follow, at the end of onboarding, or from Account.
 * Only shows sign-in options that are switched on. What the person typed survives closing the sheet and errors.
 */
export function SignInSheet({ open, reason, onClose, onSignedIn }: { open: boolean; reason: SignInReason; onClose: () => void; onSignedIn: () => Promise<void> }) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [email, setEmail] = useState("");
  const [step, setStep] = useState<"choose" | "sent" | "done">("choose");
  const [busy, setBusy] = useState<null | "email" | "code" | Provider>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(0);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    enabledProviders().then(setProviders);
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore what they typed last time
      setEmail(sessionStorage.getItem(DRAFT) ?? "");
    } catch {}
  }, []);

  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const typeEmail = (v: string) => {
    setEmail(v);
    setError(null);
    try {
      sessionStorage.setItem(DRAFT, v);
    } catch {}
  };

  const rememberWhere = () => {
    try {
      localStorage.setItem(NEXT_KEY, location.pathname + location.search);
    } catch {}
  };

  const withProvider = async (p: Provider) => {
    const sb = supabase();
    if (!sb) return setError(authErrorMessage({ message: "unsupported provider" }, "provider"));
    haptic();
    setBusy(p);
    setError(null);
    rememberWhere();
    const { error: e } = await sb.auth.signInWithOAuth({ provider: p, options: { redirectTo: `${location.origin}/auth/callback` } });
    // on success the browser is already leaving for Google / Apple
    if (e) {
      setBusy(null);
      setError(authErrorMessage(e, "provider"));
    }
  };

  const sendEmail = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) {
      setError(value ? "That email address looks incomplete, so we couldn't send anything. Check it for a typo, then send again." : "There's no email address yet. Type yours above, then tap send.");
      emailRef.current?.focus();
      return;
    }
    const sb = supabase();
    if (!sb) return setError("Email sign-in isn't switched on yet, so nothing was sent. Try again later today.");
    haptic();
    setBusy("email");
    setError(null);
    rememberWhere();
    const { error: err } = await sb.auth.signInWithOtp({ email: value, options: { emailRedirectTo: `${location.origin}/auth/callback` } });
    setBusy(null);
    if (err) return setError(authErrorMessage(err, "send"));
    setWait(RESEND_SECONDS);
    setStep("sent");
  };

  const verify = async (token: string) => {
    const sb = supabase();
    if (!sb) return;
    setBusy("code");
    setError(null);
    const { data, error: err } = await sb.auth.verifyOtp({ email: email.trim(), token, type: "email" });
    if (err || !data.session) {
      setBusy(null);
      haptic("warn");
      return setError(authErrorMessage(err, "code"));
    }
    const linked = await linkAccount(data.session.access_token);
    setBusy(null);
    if (!linked.ok) return setError(linked.error);
    await finish();
  };

  const finish = async () => {
    haptic("success");
    setStep("done");
    await onSignedIn();
    try {
      sessionStorage.removeItem(DRAFT);
    } catch {}
    setTimeout(() => {
      onClose();
      setStep("choose");
      setCode("");
    }, 1400);
  };

  // signed in from the email link in another tab: this sheet notices when the app refreshes
  useEffect(() => {
    if (!open || step !== "sent") return;
    const onFocus = async () => {
      const r = await fetch("/api/me", { cache: "no-store" }).catch(() => null);
      const me = (await r?.json().catch(() => null)) as { user?: { signedIn?: boolean } } | null;
      if (me?.user?.signedIn) finish();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step]);

  return (
    <Sheet open={open} onClose={onClose}>
      <AnimatePresence mode="wait" initial={false}>
        {step === "choose" && (
          <motion.div key="choose" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.2 }} className="pt-3 pb-2">
            <LockBadge />
            <h2 className="title mt-4 text-[26px] leading-tight">{reason.title}</h2>
            <p className="mt-1.5 text-[16px] text-ink-2">{reason.sub}</p>

            {providers.length > 0 && (
              <div className="mt-6 space-y-2">
                {providers.includes("apple") && (
                  <button onClick={() => withProvider("apple")} disabled={!!busy} className="press flex h-14 w-full items-center justify-center gap-2.5 rounded-full bg-black text-[17px] font-semibold text-white disabled:opacity-60 dark:bg-white dark:text-black">
                    <AppleIcon /> {busy === "apple" ? "Opening Apple…" : "Continue with Apple"}
                  </button>
                )}
                {providers.includes("google") && (
                  <button onClick={() => withProvider("google")} disabled={!!busy} className="press flex h-14 w-full items-center justify-center gap-2.5 rounded-full bg-surface text-[17px] font-semibold ring-1 ring-line disabled:opacity-60">
                    <GoogleIcon /> {busy === "google" ? "Opening Google…" : "Continue with Google"}
                  </button>
                )}
                <div className="flex items-center gap-3 py-2 text-[13px] text-ink-3">
                  <span className="h-px flex-1 bg-line" />
                  or with your email
                  <span className="h-px flex-1 bg-line" />
                </div>
              </div>
            )}

            <form onSubmit={sendEmail} className={providers.length ? "" : "mt-6"} noValidate>
              <label htmlFor="signin-email" className="sr-only">
                Email
              </label>
              <input
                ref={emailRef}
                id="signin-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="send"
                placeholder="you@email.com"
                value={email}
                onChange={(e) => typeEmail(e.target.value)}
                aria-invalid={!!error}
                aria-describedby={error ? "signin-error" : undefined}
                className="h-14 w-full rounded-[18px] bg-surface px-5 text-[17px] outline-none ring-2 ring-transparent transition-shadow placeholder:text-ink-3 focus:ring-brand"
              />
              <Button type="submit" size="lg" className="mt-2 w-full" disabled={!!busy}>
                {busy === "email" ? "Sending…" : "Email me a sign-in link"}
              </Button>
            </form>
            <ErrorLine error={error} />
            <p className="mt-4 text-center text-[13px] text-ink-3">Free until {FREE_UNTIL_LABEL}. We never post anything or share your email.</p>
          </motion.div>
        )}

        {step === "sent" && (
          <motion.div key="sent" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} transition={{ duration: 0.2 }} className="pt-3 pb-2 text-center">
            <motion.div initial={{ y: 12, rotate: -8, scale: 0.8 }} animate={{ y: 0, rotate: 0, scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 15 }} className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-brand-soft text-brand">
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="3" y="5" width="18" height="14" rx="3" />
                <path d="m4 7 8 6 8-6" />
              </svg>
            </motion.div>
            <h2 className="title mt-5 text-[26px] leading-tight">Check your email</h2>
            <p className="mx-auto mt-2 max-w-[340px] text-[16px] text-ink-2">
              We sent a sign-in link to <span className="font-semibold break-all text-ink">{email.trim()}</span>. Tap it on this phone and you&apos;re in.
            </p>

            <div className="mx-auto mt-6 max-w-[300px] text-left">
              <label htmlFor="signin-code" className="text-[14px] font-medium text-ink-2">
                Email has a 6-digit code instead? Type it here.
              </label>
              <input
                id="signin-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                enterKeyHint="done"
                pattern="[0-9]*"
                maxLength={6}
                placeholder="••••••"
                value={code}
                disabled={busy === "code"}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, "").slice(0, 6);
                  setCode(v);
                  setError(null);
                  if (v.length === 6) verify(v);
                }}
                aria-invalid={!!error}
                aria-describedby={error ? "signin-error" : undefined}
                className="num mt-2 h-14 w-full rounded-[18px] bg-surface text-center text-[24px] tracking-[0.4em] outline-none ring-2 ring-transparent focus:ring-brand"
              />
            </div>
            {busy === "code" && <p className="mt-3 text-[14px] text-ink-3">Checking your code…</p>}
            <ErrorLine error={error} />

            <div className="mt-6 flex items-center justify-center gap-4 text-[15px] font-semibold">
              <button onClick={() => (wait ? null : sendEmail())} disabled={wait > 0 || !!busy} className="press text-brand disabled:text-ink-3">
                {wait ? `Send again in ${wait}s` : busy === "email" ? "Sending…" : "Send again"}
              </button>
              <span className="h-4 w-px bg-line" />
              <button
                onClick={() => {
                  setStep("choose");
                  setError(null);
                  setTimeout(() => emailRef.current?.focus(), 250);
                }}
                className="press text-ink-2"
              >
                Change email
              </button>
            </div>
          </motion.div>
        )}

        {step === "done" && (
          <motion.div key="done" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.2 }} className="pt-6 pb-6 text-center">
            <motion.div initial={{ scale: 0.4, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 14 }} className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-lime">
              <svg width="34" height="34" viewBox="0 0 16 16" aria-hidden>
                <motion.path d="M3.5 8.5l3 3 6-7" stroke="#10173a" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.15, duration: 0.35 }} />
              </svg>
            </motion.div>
            <h2 className="title mt-5 text-[26px]">You&apos;re signed in</h2>
            <p className="mt-1.5 text-[16px] text-ink-2">Everything you follow is saved to your account.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </Sheet>
  );
}

function ErrorLine({ error }: { error: string | null }) {
  return (
    <AnimatePresence>
      {error && (
        <motion.p id="signin-error" role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="mt-3 rounded-2xl bg-loss-soft px-4 py-3 text-left text-[14px] leading-snug text-ink">
          {error}
        </motion.p>
      )}
    </AnimatePresence>
  );
}

function LockBadge() {
  return (
    <motion.div initial={{ scale: 0.6, rotate: -12 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 320, damping: 16 }} className="flex h-14 w-14 items-center justify-center rounded-[18px] bg-brand text-white shadow-[0_10px_24px_-10px_rgba(22,82,240,.5)]">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="5" y="10.5" width="14" height="10" rx="3" />
        <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
      </svg>
    </motion.div>
  );
}

function AppleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M16.37 12.6c-.02-2.2 1.8-3.27 1.88-3.32-1.03-1.5-2.62-1.7-3.18-1.72-1.35-.14-2.64.8-3.33.8-.69 0-1.74-.78-2.86-.76a4.24 4.24 0 0 0-3.58 2.17c-1.53 2.65-.39 6.57 1.1 8.72.73 1.05 1.6 2.23 2.73 2.19 1.1-.05 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.07 2.65-2.13.84-1.22 1.18-2.4 1.2-2.46-.03-.01-2.29-.88-2.31-3.47ZM14.2 6.13c.6-.73 1.01-1.75.9-2.76-.87.04-1.92.58-2.54 1.31-.56.65-1.05 1.68-.92 2.67.97.08 1.96-.49 2.56-1.22Z" />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
      <path fill="#4285F4" d="M22.5 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h5.9a5.05 5.05 0 0 1-2.19 3.31v2.75h3.54c2.08-1.91 3.25-4.73 3.25-8.09Z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.54-2.75c-.99.66-2.25 1.06-3.74 1.06-2.87 0-5.3-1.94-6.17-4.55H2.17v2.84A11 11 0 0 0 12 23Z" />
      <path fill="#FBBC05" d="M5.83 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.17a11 11 0 0 0 0 9.88l3.66-2.84Z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.95 10.95 0 0 0 12 1 11 11 0 0 0 2.17 7.06l3.66 2.84C6.7 7.3 9.13 5.38 12 5.38Z" />
    </svg>
  );
}
