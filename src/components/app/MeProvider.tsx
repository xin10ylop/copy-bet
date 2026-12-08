"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { DEFAULT_REASON, SignInSheet, type SignInReason } from "./SignInSheet";
import { supabase } from "@/lib/client/supabase";

export interface FollowInfo {
  address: string;
  name: string;
  profileImage: string | null;
  mode: "all" | "custom";
  sports: string[];
  timing: string[];
  minSize: number;
  includeSells: boolean;
  mutedUntil: string | null;
  createdAt: string;
}

export interface Me {
  user: {
    id: string;
    plan: "free" | "pro";
    email: string | null;
    signedIn: boolean;
    telegram: { username: string | null; name: string | null } | null;
    telegramLink: string | null;
    goal: string | null;
    favoriteSport: string | null;
  } | null;
  follows: FollowInfo[];
  searches: { id: string; name: string; query: string }[];
  limits: { follows: number | null; delayMinutes: number };
}

interface MeCtx {
  me: Me | null;
  refresh: () => Promise<void>;
  /** Open the sign-in sheet, with a reason that fits the moment. */
  signIn: (reason?: SignInReason) => void;
  signOut: () => Promise<void>;
  /** Change follows locally right away (optimistic UI); the server answer replaces it on refresh. */
  patchFollows: (fn: (f: FollowInfo[]) => FollowInfo[]) => void;
}

const ME_CACHE = "copybet:me";
const Ctx = createContext<MeCtx>({ me: null, refresh: async () => {}, signIn: () => {}, signOut: async () => {}, patchFollows: () => {} });

export function MeProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const refresh = useCallback(async () => {
    // never throws: a failed call keeps the last good copy; the first load retries a few times
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await fetch("/api/me", { cache: "no-store", signal: AbortSignal.timeout(12_000) });
        if (r.ok) {
          const next = (await r.json()) as Me;
          try {
            localStorage.setItem(ME_CACHE, JSON.stringify(next));
          } catch {}
          return setMe(next);
        }
        if (r.status < 500) return;
      } catch {}
      await new Promise((ok) => setTimeout(ok, 800 * 2 ** attempt));
    }
  }, []);
  useEffect(() => {
    // Show the last known copy at once (follow count badge, Following state), then refresh it.
    try {
      const cached = localStorage.getItem(ME_CACHE);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring the cached copy once
      if (cached) setMe((m) => m ?? (JSON.parse(cached) as Me));
    } catch {}
    refresh();
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);
  const [sheet, setSheet] = useState<{ open: boolean; reason: SignInReason }>({ open: false, reason: DEFAULT_REASON });
  const signIn = useCallback((reason?: SignInReason) => setSheet({ open: true, reason: reason ?? DEFAULT_REASON }), []);
  const close = useCallback(() => setSheet((s) => ({ ...s, open: false })), []);
  const signOut = useCallback(async () => {
    await Promise.all([fetch("/api/auth/signout", { method: "POST" }).catch(() => {}), supabase().then((sb) => sb?.auth.signOut({ scope: "local" })).catch(() => {})]);
    setMe(null);
    try {
      localStorage.removeItem(ME_CACHE);
    } catch {}
    await refresh();
  }, [refresh]);
  useEffect(() => {
    // "Sign in again" links land here with ?signin=1
    if (new URLSearchParams(location.search).get("signin") !== "1") return;
    history.replaceState(null, "", location.pathname);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opened from a link, once
    signIn();
  }, [signIn]);
  const patchFollows = useCallback((fn: (f: FollowInfo[]) => FollowInfo[]) => setMe((m) => (m ? { ...m, follows: fn(m.follows) } : m)), []);
  return (
    <Ctx.Provider value={{ me, refresh, signIn, signOut, patchFollows }}>
      {children}
      <SignInSheet open={sheet.open} reason={sheet.reason} onClose={close} onSignedIn={refresh} />
    </Ctx.Provider>
  );
}

export function useMe() {
  return useContext(Ctx);
}

export function useFollowing(address: string) {
  const { me } = useMe();
  return me?.follows.find((f) => f.address === address.toLowerCase()) ?? null;
}
