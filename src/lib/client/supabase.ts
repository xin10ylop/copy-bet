"use client";
import type { SupabaseClient } from "@supabase/supabase-js";

let client: Promise<SupabaseClient | null> | null = null;

/**
 * Supabase is used for sign-in only (data lives in our own database). Null when not configured.
 * The library is fetched on first use, so people who never sign in never download it.
 */
export function supabase(): Promise<SupabaseClient | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return Promise.resolve(null);
  client ??= import("@supabase/supabase-js")
    .then(({ createClient }) =>
      // implicit flow: a sign-in link works even when it opens in another browser than the one that asked for it
      createClient(url, key, { auth: { flowType: "implicit", persistSession: true, autoRefreshToken: false, detectSessionInUrl: true } }),
    )
    .catch(() => {
      client = null;
      return null;
    });
  return client;
}

export type Provider = "google" | "apple";

let providers: Promise<Provider[]> | null = null;

/** Sign-in buttons that actually work: only providers switched on in Supabase are shown. */
export function enabledProviders(): Promise<Provider[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return Promise.resolve([]);
  providers ??= fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, signal: AbortSignal.timeout(8000) })
    .then((r) => r.json())
    .then((s: { external?: Record<string, boolean> }) => (["apple", "google"] as const).filter((p) => s.external?.[p]))
    .catch(() => {
      providers = null;
      return [];
    });
  return providers;
}

/** Remember where to come back to after an OAuth / email-link round trip. */
export const NEXT_KEY = "cb_auth_next";

/** Hand the Supabase session to our server, which ties it to this device's CopyBet user. */
export async function linkAccount(accessToken: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const r = await fetch("/api/auth/link", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accessToken }), signal: AbortSignal.timeout(20_000) });
    if (r.ok) return { ok: true };
    const b = (await r.json().catch(() => ({}))) as { error?: string };
    return { ok: false, error: b.error ?? "We couldn't finish signing you in because our server didn't answer properly. Try signing in again in a minute." };
  } catch {
    return { ok: false, error: navigator.onLine ? "We couldn't finish signing you in because our server took too long to answer. Try again in a minute." : "You're offline, so we couldn't finish signing you in. Reconnect, then try again." };
  }
}

/** Supabase errors, said like a person. Each one: what happened, why, one next step. */
export function authErrorMessage(e: { message?: string; status?: number; code?: string } | null | undefined, action: "send" | "code" | "provider"): string {
  if (typeof navigator !== "undefined" && !navigator.onLine) return "You're offline, so nothing was sent. Reconnect to the internet, then try again.";
  const m = (e?.message ?? "").toLowerCase();
  if (e?.status === 429 || m.includes("rate limit") || m.includes("security purposes"))
    return action === "send" ? "We've sent several sign-in emails in a short time, so the next one is on hold for a moment. Wait a minute, then tap send again." : "There were a few tries in a row, so sign-in is paused for a moment. Wait a minute, then try again.";
  if (action === "code") return "That code didn't work. It may have a typo or be from an older email. Check the newest email from CopyBet and type that code.";
  if (m.includes("email") && (m.includes("invalid") || m.includes("valid")))
    return "That email address looks incomplete, so we couldn't send anything. Check it for a typo, then send again.";
  if (m.includes("provider is not enabled") || m.includes("unsupported provider")) return "That sign-in option isn't switched on yet. Use your email for now.";
  return action === "send" ? "Our email service didn't respond, so the sign-in email wasn't sent. Wait a moment, then tap send again." : "We couldn't reach the sign-in service. Wait a moment, then try again.";
}
