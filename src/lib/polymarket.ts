// Thin client for Polymarket's public APIs.
// Data API v2: https://data-api.polymarket.com/v2  (leaderboard, positions, trades, user stats)
// Gamma API:   https://gamma-api.polymarket.com     (events, sports metadata)

const DATA = "https://data-api.polymarket.com/v2";
const GAMMA = "https://gamma-api.polymarket.com";

export type TimePeriod = "day" | "week" | "month" | "all";

export interface LeaderboardEntry {
  rank: number;
  user_id: string;
  pnl: number;
  volume: number;
  user_name: string;
  profile_image: string;
  x_username: string;
  verified: boolean;
}

export interface Position {
  proxy_wallet: string;
  token_id: string;
  condition_id: string;
  current_size: number;
  avg_price: number;
  /** cost of the shares still held (exact) */
  entry_cost_usdc: number;
  /** trading fees paid on entry */
  entry_fees_usdc?: number;
  /** entry_cost_usdc + entry_fees_usdc */
  total_cost_usdc: number;
  /** realized_pnl as a % of the (exact) entry cost, excluding fees */
  percent_realized_pnl?: number;
  current_price: number;
  current_value: number;
  total_size: number;
  realized_pnl: number;
  unrealized_pnl: number;
  total_pnl: number;
  status: "OPEN" | "REDEEMABLE" | "REDEEMABLE_LOST" | "MERGEABLE" | "CLOSED";
  redeemable: boolean;
  mergeable: boolean;
  title: string;
  slug: string;
  icon: string;
  event_id: string;
  event_slug: string;
  outcome: string;
  outcome_index: number;
  end_date: string;
  last_event_at: number;
  first_entry_at: number;
  name?: string;
  profile_image?: string;
  verified?: boolean;
}

export interface Trade {
  proxy_wallet: string;
  side: "BUY" | "SELL";
  condition_id: string;
  size: number;
  price: number;
  timestamp: number;
  title: string;
  slug: string;
  icon: string;
  event_slug: string;
  outcome: string;
  outcome_index: number;
  name: string;
  pseudonym: string;
  transaction_hash: string;
}

export interface GammaEvent {
  id: string;
  slug: string;
  title: string;
  startTime?: string | null;
  endDate?: string | null;
  tags?: { slug: string }[];
}

interface Page<T> {
  data: T[];
  pagination?: { has_more: boolean; next_cursor: string | null };
}

// Polymarket rate-limits by IP. Every request in this process goes through one pacer, and a 429
// pauses all of them (not just the one that got it), so parallel work can't keep hammering the API.
const MIN_GAP_MS = 120;
let nextSlot = 0;
/** A 429 pauses every request to that host (Gamma and the data API are limited separately). */
const coolUntil = new Map<string, number>();
const hostOf = (url: string) => new URL(url).host;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function pace(host: string) {
  const now = Date.now();
  const at = Math.max(now, nextSlot, coolUntil.get(host) ?? 0);
  nextSlot = at + MIN_GAP_MS;
  if (at > now) await sleep(at - now);
}

/**
 * `deadline` (epoch ms) is for requests someone is waiting on: rather than queue behind a rate-limit pause
 * or retry past it, give up, so the page can show what it has.
 */
async function getJson<T>(url: string, attempt = 0, deadline?: number): Promise<T> {
  const host = hostOf(url);
  if (deadline !== undefined && Math.max(nextSlot, coolUntil.get(host) ?? 0) > deadline) throw new Error("Polymarket is busy (no time left to wait)");
  await pace(host);
  const res = await fetch(url, { cache: "no-store", headers: { accept: "application/json" }, signal: deadline !== undefined ? AbortSignal.timeout(Math.max(1000, deadline - Date.now())) : undefined });
  if ((res.status === 429 || res.status >= 500) && attempt < 9) {
    // Respect Retry-After when given, otherwise exponential backoff with jitter.
    const retryAfter = Number(res.headers.get("retry-after"));
    const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt + Math.random() * 500;
    if (res.status === 429) coolUntil.set(host, Math.max(coolUntil.get(host) ?? 0, Date.now() + Math.min(wait, 45_000)));
    if (deadline !== undefined && Date.now() + Math.min(wait, 45_000) > deadline) throw new Error(`Polymarket ${res.status}, no time left to retry`);
    await sleep(Math.min(wait, 45_000));
    return getJson<T>(url, attempt + 1, deadline);
  }
  if (!res.ok) throw new Error(`Polymarket ${res.status} for ${url}`);
  return (await res.json()) as T;
}

function qs(params: Record<string, string | number | boolean | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") p.set(k, String(v));
  return p.toString();
}

/** Read every page of a cursor-paginated endpoint, up to maxRows. */
async function paginate<T>(path: string, params: Record<string, string | number | boolean | undefined>, maxRows: number, deadline?: number): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | null | undefined;
  do {
    // v2 requires the same anchor (user/condition) alongside every cursor.
    const page = await getJson<Page<T>>(`${DATA}${path}?${qs(cursor ? { ...params, limit: undefined, cursor } : params)}`, 0, deadline);
    out.push(...(page.data ?? []));
    cursor = page.pagination?.has_more ? page.pagination.next_cursor : null;
  } while (cursor && out.length < maxRows);
  return out.slice(0, maxRows);
}

/**
 * What the bettor paid for a position, fees included, so a total loss is exactly -100%.
 * avg_price has only 4 decimals (off by up to ~10% on long shots), so prefer the exact fields:
 * the cost of shares still held (entry_cost_usdc), or the cost implied by the realized return %.
 */
export function stakeOf(p: Position): number {
  const fees = p.entry_fees_usdc ?? 0;
  if (p.status === "CLOSED") {
    // Everything sold or redeemed: the realized return % pins down the exact cost.
    const pct = p.percent_realized_pnl ?? 0;
    if (Math.abs(pct) >= 0.5 && Math.abs(p.realized_pnl) > 0) {
      const exact = p.realized_pnl / (pct / 100);
      if (exact > 0 && Number.isFinite(exact)) return exact + fees;
    }
  } else if (p.current_size > 0 && p.entry_cost_usdc > 0 && p.current_size >= 0.2 * p.total_size) {
    // Still (mostly) held: exact cost of the held shares, scaled up for any part sold.
    return p.entry_cost_usdc * (p.total_size / p.current_size) + fees;
  }
  return p.avg_price * p.total_size + fees;
}

export function sportsLeaderboard(period: TimePeriod, sortBy: "PNL" | "VOLUME" = "PNL", max = 500) {
  return paginate<LeaderboardEntry>("/leaderboard", { time_period: period, category: "sports", sort_by: sortBy, limit: Math.min(max, 500) }, max);
}

const POSITION_FIELDS = [
  "token_id", "condition_id", "current_size", "avg_price", "entry_cost_usdc", "entry_fees_usdc", "total_cost_usdc", "current_price", "current_value",
  "total_size", "realized_pnl", "unrealized_pnl", "total_pnl", "percent_realized_pnl", "status", "redeemable", "mergeable", "title", "icon",
  "event_slug", "outcome", "outcome_index", "end_date", "last_event_at", "first_entry_at", "name", "profile_image", "verified",
] as const;

export async function positions(user: string, status: Position["status"], max = 2000): Promise<Position[]> {
  const rows = await paginate<Position>("/positions", { user, status, limit: 1000, sort_by: "TIMESTAMP", sort_direction: "DESC" }, max);
  // Keep only the fields we use: very active accounts return tens of thousands of rows.
  return rows.map((r) => Object.fromEntries(POSITION_FIELDS.map((k) => [k, (r as unknown as Record<string, unknown>)[k]])) as unknown as Position);
}

/** One pick of a combo. */
export interface ComboLegRaw {
  leg_index: number;
  /** the pick's outcome token (same id as a single bet on it) */
  leg_position_id: string;
  leg_condition_id: string;
  leg_outcome_index: number;
  leg_outcome_label: string;
  leg_status?: string | null; // OPEN | RESOLVED_WIN | RESOLVED_LOSS | …
  leg_resolved_at?: string | null;
  leg_current_price?: number | null;
  market?: { question?: string; title?: string; slug?: string; end_date?: string; event?: { event_slug?: string; event_title?: string } };
}

/** A combo (Polymarket "Combos"): one bet on several picks that pays only if every pick hits. */
export interface ComboPosition {
  combo_condition_id: string;
  combo_position_id: string;
  proxy_wallet: string;
  /** 0 = "Yes" (every pick hits), 1 = "No" (at least one fails) */
  outcome_index: number;
  outcome_label: string;
  current_size: number;
  entry_avg_price_usdc: number;
  entry_cost_usdc: number;
  gross_entry_cost_usdc?: number;
  entry_fees_usdc?: number;
  realized_payout_usdc?: number;
  status: string; // OPEN | REDEEMABLE | PARTIAL | RESOLVED_WIN | RESOLVED_LOSS | RESOLVED_PARTIAL
  redeemable?: boolean;
  first_entry_at?: string | null;
  resolved_at?: string | null;
  updated_at?: string | null;
  legs_total: number;
  legs_pending: number;
  legs: ComboLegRaw[];
}

/** A user's combos: "OPEN" (still held, incl. unredeemed) or settled history (RESOLVED_WIN,RESOLVED_LOSS,RESOLVED_PARTIAL). */
export async function comboPositions(user: string, status: string, max = 1000, opts: { condition?: string[]; deadline?: number } = {}): Promise<ComboPosition[]> {
  const rows = await paginate<ComboPosition>("/positions/combos", { user, status, condition: opts.condition?.join(","), limit: Math.min(max, 500), sort_by: "FIRST_ENTRY", sort_direction: "DESC" }, max, opts.deadline);
  // A settled listing also includes the account's other wallets: keep this wallet's own.
  return rows.filter((r) => !r.proxy_wallet || r.proxy_wallet.toLowerCase() === user.toLowerCase());
}

export function trades(user: string, max = 50) {
  return paginate<Trade>("/trades", { user, limit: Math.min(max, 500) }, max);
}

export async function gammaEvents(slugs: string[], concurrency = 4): Promise<GammaEvent[]> {
  const out: GammaEvent[] = [];
  const run = async (list: string[], size: number) => {
    const chunks: string[][] = [];
    for (let i = 0; i < list.length; i += size) chunks.push(list.slice(i, i + size));
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        for (let chunk = chunks.shift(); chunk; chunk = chunks.shift()) {
          const q = chunk.map((s) => `slug=${encodeURIComponent(s)}`).join("&");
          try {
            out.push(...(await getJson<GammaEvent[]>(`${GAMMA}/events?${q}&limit=${chunk.length}`)));
          } catch {
            // retried below in smaller chunks
          }
        }
      }),
    );
  };
  await run(slugs, 40);
  // Anything missing (a failed or truncated request) gets one more try in small chunks.
  const got = new Set(out.map((e) => e.slug));
  const missing = slugs.filter((s) => !got.has(s));
  if (missing.length) await run(missing, 10);
  return out;
}

/** Any Gamma endpoint, e.g. gamma("/sports") — paced and retried like every other call. */
export function gamma<T>(pathAndQuery: string, deadline?: number): Promise<T> {
  return getJson<T>(`${GAMMA}${pathAndQuery}`, 0, deadline);
}

export interface Holder {
  proxy_wallet: string;
  token_id: string;
  amount: number;
  outcome_index: number;
  name?: string;
  pseudonym?: string;
  profile_image?: string;
}

/** The biggest holders of each outcome of these markets (up to `limit` per outcome). */
export async function holders(conditionIds: string[], limit = 50, deadline?: number): Promise<Holder[]> {
  if (!conditionIds.length) return [];
  const page = await getJson<Page<{ token_id: string; holders: Holder[] }>>(`${DATA}/holders?${qs({ condition: conditionIds.join(","), limit })}`, 0, deadline);
  return (page.data ?? []).flatMap((t) => t.holders ?? []);
}

/** One user's positions in these markets only (cheap, unlike reading their whole history). */
export function positionsIn(user: string, conditionIds: string[], deadline?: number): Promise<Position[]> {
  return paginate<Position>("/positions", { user, condition: conditionIds.join(","), limit: 100 }, 200, deadline);
}

/** Polymarket generates names like "0xabc…-1759935795465" for users without a username. */
export function displayName(name: string | undefined | null, pseudonym: string | undefined | null, address: string): string {
  if (name && !/^0x[0-9a-f]{40}/i.test(name)) return name;
  if (pseudonym) return pseudonym.replace(/-/g, " ");
  return shortAddress(address);
}

export function shortAddress(a: string): string {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

export function polymarketProfileUrl(address: string) {
  return `https://polymarket.com/profile/${address}`;
}

export function polymarketEventUrl(eventSlug: string) {
  return `https://polymarket.com/event/${eventSlug}`;
}
