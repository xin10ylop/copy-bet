"use client";
import { useCallback, useEffect, useState } from "react";

/**
 * Client data loading: timeout, retries on network/5xx errors, request de-duplication and an in-memory
 * cache, so going back to a page shows what was already loaded instantly (then refreshes quietly).
 */
type Entry = { at: number; data: unknown };
const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();

export class ApiError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
  }
}

const OFFLINE = "You're offline, so this couldn't load. It will load by itself as soon as you're back online.";
const SLOW = "Our server took too long to answer, so this didn't load. Tap Try again.";
const failMessage = () => (typeof navigator !== "undefined" && !navigator.onLine ? OFFLINE : SLOW);

export async function getJson<T>(url: string, { timeoutMs = 15_000, retries = 2 } = {}): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (r.ok) return (await r.json()) as T;
      const body = await r.json().catch(() => ({}) as { error?: string });
      if (r.status < 500 && r.status !== 429) throw new ApiError(body.error ?? "This page asked for something that isn't there anymore. Go back and pick it again.", false);
      last = new ApiError(SLOW, true);
    } catch (e) {
      if (e instanceof ApiError && !e.retryable) throw e;
      last = e;
    }
    if (attempt < retries) await new Promise((ok) => setTimeout(ok, 700 * 2 ** attempt));
  }
  throw last instanceof ApiError ? last : new ApiError(failMessage(), true);
}

/** Load once per URL at a time; share the result with every caller. */
export function load<T>(url: string): Promise<T> {
  let p = inflight.get(url) as Promise<T> | undefined;
  if (!p) {
    p = getJson<T>(url)
      .then((data) => {
        cache.set(url, { at: Date.now(), data });
        return data;
      })
      .finally(() => inflight.delete(url));
    inflight.set(url, p);
  }
  return p;
}

export const peek = <T,>(url: string): { data: T; age: number } | null => {
  const e = cache.get(url);
  return e ? { data: e.data as T, age: Date.now() - e.at } : null;
};
export const remember = (url: string, data: unknown) => cache.set(url, { at: Date.now(), data });

/** Warm the cache for a URL someone is likely to open next (a neighbouring timeframe, say). Never throws. */
export function prefetch(url: string, maxAgeMs = 60_000) {
  const hit = peek(url);
  if ((hit && hit.age < maxAgeMs) || inflight.has(url)) return;
  load(url).catch(() => {});
}

/**
 * Stale-while-revalidate hook: cached data renders immediately; it reloads in the background when older
 * than maxAgeMs. When the URL changes (a new timeframe or filter) and there's no cached copy yet, the
 * previous data stays on screen with `pending: true` instead of blanking to a skeleton.
 * An error only replaces the screen when there is nothing to show.
 */
export function useApi<T>(url: string | null, maxAgeMs = 60_000) {
  const [state, setState] = useState<{ url: string | null; data: T | null; error: string | null; retryable?: boolean; stale?: boolean }>(() => ({ url, data: url ? (peek<T>(url)?.data ?? null) : null, error: null }));
  const [tick, setTick] = useState(0);
  if (state.url !== url) {
    // new URL: its cached copy if we have one, otherwise keep showing the previous data (marked stale) until it loads
    const hit = url ? peek<T>(url) : null;
    setState(hit ? { url, data: hit.data, error: null } : { url, data: url ? state.data : null, error: null, stale: !!(url && state.data) });
  }
  useEffect(() => {
    if (!url) return;
    const hit = peek<T>(url);
    if (hit && hit.age < maxAgeMs && tick === 0) return;
    let cancelled = false;
    load<T>(url)
      .then((data) => !cancelled && setState({ url, data, error: null }))
      .catch((e: Error) => !cancelled && setState((s) => (s.url === url && s.data && !s.stale ? s : { url, data: null, error: e.message || failMessage(), retryable: !(e instanceof ApiError) || e.retryable })));
    return () => {
      cancelled = true;
    };
  }, [url, maxAgeMs, tick]);
  const reload = useCallback(() => {
    if (url) cache.delete(url);
    setState((s) => ({ ...s, error: null }));
    setTick((t) => t + 1);
  }, [url]);
  return { data: state.url === url ? state.data : null, error: state.url === url ? state.error : null, retryable: state.retryable !== false, pending: !!state.stale, reload };
}
