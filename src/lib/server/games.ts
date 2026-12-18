// Games tab: every live and upcoming game on Polymarket, in every sport, and which top bettors have money on it.
//
// "Top bettor" = anyone on Polymarket's sports leaderboards we track (the top 1,000 by profit all time,
// this month or this week; see indexer.trackedBettors). Nobody is filtered out on top of that.
// Who's on a game comes from two places, merged: the open bets we already index for tracked bettors, and
// Polymarket's list of the biggest holders of every outcome of every market of the game (which also
// catches bets placed since a bettor was last indexed).

import { after } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { comboPositions, gamma, holders, positionsIn, displayName } from "../polymarket";
import { classifySlug, COVERED_SPORTS, isWomensLeague, leagueName, loadLeagueCodes, SPORTS, sportLabel } from "../sports";
import { toBookmakerBet } from "../betFormat";
import { liveOpenWhere } from "./bets";
import { GAME_OVER_MS, fullCondition, type ComboLeg } from "./indexer";
import type { GameBet, GameBettor, GameCombo, GameDetail, GameLeague, GameLine, GameSummary, GameTeam, GamesResponse, Side } from "../games";
import { SURE_PRICE } from "../games";

/** Games starting within this window are listed. */
const AHEAD_MS = 48 * 3600_000;
/** A game that started less than this long ago (and hasn't ended) is shown as live. */
const LIVE_MS = 3.5 * 3600_000;
const LIST_TTL_MS = 3 * 60_000;
const DETAIL_TTL_MS = 90_000;
/** Polymarket's tag on every single-game event, in every sport. */
const GAMES_TAG = "100639";
const GAME_SLUG = /^[a-z0-9]+-[a-z0-9]+-[a-z0-9]+-\d{4}-\d{2}-\d{2}$/;
const GAME_PREFIX = /^[a-z0-9]+-[a-z0-9]+-[a-z0-9]+-\d{4}-\d{2}-\d{2}/;
/** Extra events Polymarket opens next to a game for more markets ("<game>-more-markets", …). */
const SIBLINGS = ["more-markets", "halftime-result", "second-half-result", "exact-score", "first-half-exact-score", "exact-margin", "first-to-score", "player-props", "total-corners", "first-td-scorer"];
/** Holdings worth less than this are dust, not bets. */
const MIN_USD = 5;
/** Polymarket accepts at most this many markets per holders/positions request. */
const PER_REQUEST = 20;
/** Positions lookups per game page, for exact stakes of bets we haven't indexed yet. */
const MAX_LOOKUPS = 60;
/** Someone is waiting on these: stop asking Polymarket after this long and show what we have. */
const LIST_BUDGET_MS = 30_000;
const DETAIL_BUDGET_MS = 20_000;

interface GammaTeam {
  name: string;
  alias?: string | null;
  abbreviation?: string | null;
  logo?: string | null;
  color?: string | null;
}
interface GammaMarket {
  conditionId: string;
  question?: string;
  groupItemTitle?: string | null;
  outcomes?: string;
  outcomePrices?: string;
  clobTokenIds?: string;
  sportsMarketType?: string | null;
}
interface GammaGame {
  id: string;
  slug: string;
  title: string;
  startTime?: string | null;
  closed?: boolean;
  ended?: boolean | null;
  teams?: GammaTeam[] | null;
  markets?: GammaMarket[];
}

/** What a token (one outcome of one market) means for this game. */
interface TokenInfo {
  conditionId: string;
  market: string;
  selection: string;
  /** Set for "team X (or the draw) to win". */
  side: Side | null;
  /** Current price, 0–1. */
  price: number | null;
  moneyline: boolean;
}

interface Built {
  summary: GameSummary;
  title: string;
  eventSlugs: string[];
  tokens: Map<string, TokenInfo>;
  /** Moneyline markets (one call to Polymarket's holders covers a game in the list). */
  moneyline: string[];
  conditions: string[];
}

interface Holding {
  token: string;
  shares: number;
  /** USD paid for the shares still held; null until we know it. */
  cost: number | null;
}

// ---------- league metadata (logos) and the tracked bettors ----------

let leagueMeta: { at: number; logo: Map<string, string | null> } | null = null;

async function leagueLogos() {
  if (leagueMeta && Date.now() - leagueMeta.at < 6 * 3600_000) return leagueMeta.logo;
  const rows = await gamma<{ sport: string; image?: string }[]>("/sports");
  leagueMeta = { at: Date.now(), logo: new Map(rows.map((r) => [r.sport.toLowerCase(), r.image || null])) };
  return leagueMeta.logo;
}

let trackedCache: { at: number; set: Set<string> } | null = null;

/** Everyone we track (Polymarket's sports leaderboards). */
async function tracked(): Promise<Set<string>> {
  if (trackedCache && Date.now() - trackedCache.at < 10 * 60_000) return trackedCache.set;
  const rows = await db.bettor.findMany({ select: { address: true } });
  trackedCache = { at: Date.now(), set: new Set(rows.map((r) => r.address)) };
  return trackedCache.set;
}

// ---------- building a game from Gamma events ----------

// Polymarket's US-league logos are plain abbreviation tiles; ESPN has the real ones under nearly the same codes.
const ESPN_LEAGUES = new Set(["nba", "nfl", "nhl"]);
const ESPN_CODE: Record<string, Record<string, string>> = { nba: { uta: "utah", nop: "no" }, nhl: { lak: "la", cal: "cgy", las: "vgk" } };

function teamOf(league: string, t: GammaTeam): GameTeam {
  const abbr = (t.abbreviation || "").toLowerCase();
  const espn = ESPN_LEAGUES.has(league) && /^[a-z]{2,4}$/.test(abbr) ? `https://a.espncdn.com/i/teamlogos/${league}/500/${ESPN_CODE[league]?.[abbr] ?? abbr}.png` : null;
  return { name: t.name, short: t.alias || t.name.replace(/^(AFC|FC|CF)\s+|\s+(AFC|FC|CF)$/g, ""), logo: espn ?? t.logo ?? null, color: t.color || null };
}

const arr = (s?: string) => {
  try {
    const v = JSON.parse(s || "[]");
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
};
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Sports covered for now. */
const COVERED = COVERED_SPORTS;

function build(e: GammaGame, siblings: GammaGame[], logos: Map<string, string | null>, now: number): Built | null {
  if (!GAME_SLUG.test(e.slug) || !e.startTime || (e.teams?.length ?? 0) !== 2) return null;
  const league = e.slug.split("-")[0];
  const sport = classifySlug(e.slug)?.sport ?? "other";
  // Men's games in the covered sports only.
  if (!COVERED.has(sport) || isWomensLeague(league) || /\bwomen\b|\(w\)/i.test(`${e.title} ${e.teams!.map((t) => t.name).join(" ")}`)) return null;
  const teams = [teamOf(league, e.teams![0]), teamOf(league, e.teams![1])] as [GameTeam, GameTeam];
  const start = Date.parse(e.startTime);
  const sideOf = (who: string): Side | null => {
    const w = norm(who);
    // "Draw (Atlético vs. Valencia)" names both teams: settle the draw first
    if (/^draw\b/.test(w)) return "draw";
    for (const [i, t] of e.teams!.entries()) {
      const names = [t.name, t.alias].filter(Boolean).map((x) => norm(String(x)));
      if (names.some((n) => n === w || (n.length > 3 && (w.includes(n) || n.includes(w))))) return i === 0 ? "a" : "b";
    }
    return /\bdraw\b/.test(w) ? "draw" : null;
  };
  const winLabel = (s: Side) => (s === "draw" ? "Draw" : `${teams[s === "a" ? 0 : 1].short} to win`);

  const tokens = new Map<string, TokenInfo>();
  const conditions: string[] = [];
  const moneyline: string[] = [];
  const odds: GameSummary["odds"] = { a: null, b: null, draw: null };
  for (const ev of [e, ...siblings]) {
    for (const m of ev.markets ?? []) {
      const outcomes = arr(m.outcomes);
      const prices = arr(m.outcomePrices).map(Number);
      const ids = arr(m.clobTokenIds);
      if (!m.conditionId || outcomes.length !== ids.length || !ids.length) continue;
      conditions.push(m.conditionId);
      const isML = ev === e && m.sportsMarketType === "moneyline" && outcomes.length === 2;
      if (isML) moneyline.push(m.conditionId);
      const threeWay = isML && norm(outcomes[0]) === "yes";
      const mlSide = threeWay ? sideOf(m.groupItemTitle || m.question || "") : null;
      outcomes.forEach((o, i) => {
        const price = Number.isFinite(prices[i]) ? prices[i] : null;
        const label = toBookmakerBet(m.question || ev.title, o, e.title, sport, i);
        let side: Side | null = null;
        // A bare "Yes"/"No" means nothing on its own: say what it's a yes to.
        let selection = /^(yes|no)$/i.test(label.selection) ? `${label.market}: ${label.selection}` : label.selection;
        if (isML) {
          // Three-way football: one Yes/No market per team and one for the draw. "No" on one is a double chance.
          side = threeWay ? (i === 0 ? mlSide : null) : sideOf(o);
          if (side) {
            selection = winLabel(side);
            if (odds[side] === null) odds[side] = price;
          } else if (threeWay && mlSide) selection = mlSide === "draw" ? "Either team to win" : `${teams[mlSide === "a" ? 1 : 0].short} or draw`;
        }
        tokens.set(ids[i], { conditionId: m.conditionId, market: isML ? (side || !threeWay ? "Result" : "Double chance") : label.market, selection, side, price, moneyline: isML });
      });
    }
  }

  return {
    title: e.title,
    eventSlugs: [e.slug, ...siblings.map((s) => s.slug)],
    tokens,
    moneyline,
    conditions: [...new Set(conditions)],
    summary: {
      slug: e.slug,
      league,
      leagueName: leagueName(league),
      leagueLogo: logos.get(league) ?? null,
      sport,
      startTime: new Date(start).toISOString(),
      live: start <= now,
      teams,
      odds,
      topCount: 0,
      split: { a: 0, b: 0, draw: 0 },
    },
  };
}

/** Each game's holdings by wallet: a map game slug → wallet → token → holding. */
type Book = Map<string, Map<string, Map<string, Holding>>>;

function addHolding(book: Book, slug: string, wallet: string, h: Holding, fresh: boolean) {
  const byWallet = book.get(slug)!;
  const mine = byWallet.get(wallet) ?? new Map<string, Holding>();
  const prev = mine.get(h.token);
  if (!prev) mine.set(h.token, h);
  else if (fresh) {
    // Holders lists are live; our indexed copy has the exact cost. Keep both: live shares, cost scaled to them.
    const cost = prev.cost !== null && prev.shares > 0 ? (prev.cost * h.shares) / prev.shares : h.cost;
    mine.set(h.token, { token: h.token, shares: h.shares, cost });
  } else if (prev.cost === null) mine.set(h.token, { ...prev, cost: h.shares > 0 ? (h.cost! * prev.shares) / h.shares : null });
  byWallet.set(wallet, mine);
}

/** Who's on these games: our indexed open bets plus Polymarket's top holders of the given markets. */
async function collect(games: Built[], conditionsOf: (g: Built) => string[], deadline: number): Promise<Book> {
  const book: Book = new Map(games.map((g) => [g.summary.slug, new Map()]));
  const who = await tracked();

  // 1. Indexed open bets (exact cost; up to a few hours old).
  const gameOfEvent = new Map<string, Built>();
  for (const g of games) for (const s of g.eventSlugs) gameOfEvent.set(s, g);
  const rows = await db.openPosition.findMany({
    where: { eventSlug: { in: [...gameOfEvent.keys()] }, ...liveOpenWhere() },
    select: { id: true, bettorId: true, eventSlug: true, size: true, cost: true },
  });
  for (const r of rows) {
    const g = gameOfEvent.get(r.eventSlug)!;
    const token = r.id.slice(r.id.indexOf(":") + 1);
    if (!g.tokens.has(token)) continue;
    addHolding(book, g.summary.slug, r.bettorId, { token, shares: r.size, cost: r.cost }, false);
  }

  // 2. Polymarket's live holder lists, 20 markets per request.
  const gameOfToken = new Map<string, Built>();
  for (const g of games) for (const t of g.tokens.keys()) gameOfToken.set(t, g);
  const chunks: string[][] = [];
  let chunk: string[] = [];
  for (const g of games)
    for (const c of conditionsOf(g)) {
      chunk.push(c);
      if (chunk.length === PER_REQUEST) {
        chunks.push(chunk);
        chunk = [];
      }
    }
  if (chunk.length) chunks.push(chunk);
  await Promise.all(
    Array.from({ length: 12 }, async () => {
      for (let c = chunks.shift(); c; c = chunks.shift()) {
        const list = await holders(c, 50, deadline).catch(() => []);
        for (const h of list) {
          const wallet = h.proxy_wallet.toLowerCase();
          if (!who.has(wallet) || !(h.amount > 0)) continue;
          const g = gameOfToken.get(h.token_id);
          if (g) addHolding(book, g.summary.slug, wallet, { token: h.token_id, shares: h.amount, cost: null }, true);
        }
      }
    }),
  );
  for (const g of games) for (const mine of book.get(g.summary.slug)!.values()) dropHedges(g, mine);
  return book;
}

/**
 * Hedges aren't picks (same rule as the records): when a wallet holds both sides of one market,
 * neither side counts. `seen` adds tokens we know they hold but haven't kept (from a lookup).
 */
function dropHedges(g: Built, mine: Map<string, Holding>, seen: Iterable<string> = []) {
  const sides = new Map<string, Set<string>>();
  const note = (token: string) => {
    const c = g.tokens.get(token)?.conditionId;
    if (c) sides.set(c, (sides.get(c) ?? new Set<string>()).add(token));
  };
  for (const h of mine.values()) if (h.shares > 0) note(h.token);
  for (const t of seen) note(t);
  for (const [token] of [...mine]) if ((sides.get(g.tokens.get(token)?.conditionId ?? "")?.size ?? 1) > 1) mine.delete(token);
}

const valueOf = (g: Built, h: Holding) => {
  const p = g.tokens.get(h.token)?.price;
  return p === null || p === undefined ? null : p * h.shares;
};
/** Real bets only: dust (a few cents left after selling) doesn't count. */
/** A bet that counts: at least MIN_USD, and not bought at 97¢+ (collecting on a near-certain result). */
const real = (g: Built, h: Holding) => (h.cost ?? valueOf(g, h) ?? h.shares) >= MIN_USD && !(h.cost !== null && h.shares > 0 && h.cost / h.shares >= SURE_PRICE);

/** Side each wallet backs to win, if it's one side only. */
function sideOfWallet(g: Built, hs: Holding[]): Side | null {
  const sides = new Set(hs.map((h) => g.tokens.get(h.token)?.side).filter((s): s is Side => !!s));
  return sides.size === 1 ? [...sides][0] : null;
}

/** Counts top bettors on a game: anyone with a real bet on it, or a combo with a pick on it. */
function tally(g: Built, byWallet: Map<string, Map<string, Holding>>, comboWallets: Set<string> = new Set()) {
  g.summary.topCount = 0;
  g.summary.split = { a: 0, b: 0, draw: 0 };
  const counted = new Set<string>();
  for (const [wallet, hs] of byWallet) {
    const list = [...hs.values()].filter((h) => real(g, h));
    if (!list.length) continue;
    counted.add(wallet);
    const side = sideOfWallet(g, list);
    if (side) g.summary.split[side]++;
  }
  for (const w of comboWallets) counted.add(w);
  g.summary.topCount = counted.size;
}

// ---------- combos ----------

type ComboRow = { id: string; bettorId: string; comboCondition: string; against: boolean; cost: number; shares: number; legs: ComboLeg[] };

/** Open combos (indexed) with a pick in any of these markets. A combo whose games are all over is waiting for a result. */
async function openCombos(conditions: string[]): Promise<ComboRow[]> {
  if (!conditions.length) return [];
  const rows = await db.comboBet.findMany({
    where: { open: true, legConditions: { hasSome: conditions }, OR: [{ lastStartAt: null }, { lastStartAt: { gte: new Date(Date.now() - GAME_OVER_MS) } }] },
    select: { id: true, bettorId: true, comboCondition: true, against: true, cost: true, shares: true, legs: true },
  });
  return rows.map((r) => ({ ...r, legs: r.legs as unknown as ComboLeg[] }));
}

/** Still alive: a "Yes" combo dies with its first lost pick, and an "against" one is decided once a pick loses. */
const alive = (c: ComboRow) => !c.legs.some((l) => l.st === "l");

/**
 * Combos are indexed (up to a day old), so on a game page they're re-read from Polymarket: sold or settled
 * ones drop out, and the picks' results are brought up to date. Biggest first, within the page's time budget.
 */
async function refreshCombos(rows: ComboRow[], deadline: number): Promise<ComboRow[]> {
  const byWallet = new Map<string, ComboRow[]>();
  for (const r of rows) byWallet.set(r.bettorId, [...(byWallet.get(r.bettorId) ?? []), r]);
  const queue = [...byWallet.entries()].sort((a, b) => b[1].reduce((t, r) => t + r.cost, 0) - a[1].reduce((t, r) => t + r.cost, 0)).slice(0, 25);
  const gone = new Set<string>();
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        const [wallet, mine] = item;
        const ids = [...new Set(mine.map((r) => r.comboCondition))].slice(0, 20);
        const live = await comboPositions(wallet, "OPEN", 100, { condition: ids, deadline }).catch(() => null);
        if (!live) continue; // no answer: keep what we have
        const byId = new Map(live.map((c) => [`${wallet}:${c.combo_position_id}`, c]));
        for (const r of mine) {
          if (!ids.includes(r.comboCondition)) continue;
          const c = byId.get(r.id);
          if (!c || !(c.current_size > 0)) {
            gone.add(r.id);
            continue;
          }
          r.shares = c.current_size;
          const st = new Map(c.legs.map((l) => [l.leg_position_id, l.leg_status === "RESOLVED_WIN" ? "w" : l.leg_status === "RESOLVED_LOSS" ? "l" : l.leg_resolved_at ? "v" : "o"] as const));
          r.legs = r.legs.map((l) => ({ ...l, st: st.get(l.tok) ?? l.st }));
        }
      }
    }),
  );
  return rows.filter((r) => !gone.has(r.id) && alive(r));
}

// ---------- the list ----------

interface ListCache {
  at: number;
  data: GamesResponse;
  /** Extra events of each game (more markets, half-time result…). */
  siblings: Map<string, string[]>;
}
let listCache: ListCache | null = null;
let listInflight: Promise<ListCache> | null = null;

/** An older list is shown right away (and rebuilt behind it) for this long. */
const LIST_STALE_MS = 20 * 60_000;
const SNAPSHOT_KEY = "games-list";
let snapshotRead = false;

function refreshList(): Promise<ListCache> {
  listInflight ??= buildList()
    .then((c) => {
      listCache = c;
      // Kept in the database too, so a server that just started shows it instead of building it from scratch.
      const data = JSON.parse(JSON.stringify({ at: c.at, data: c.data, siblings: [...c.siblings] })) as Prisma.InputJsonObject;
      db.snapshot
        .upsert({ where: { key: SNAPSHOT_KEY }, create: { key: SNAPSHOT_KEY, data }, update: { data } })
        .catch((e: Error) => console.log("[games] snapshot save failed", e.message));
      return c;
    })
    .finally(() => (listInflight = null));
  return listInflight;
}

async function readSnapshot(): Promise<ListCache | null> {
  snapshotRead = true;
  const row = await db.snapshot.findUnique({ where: { key: SNAPSHOT_KEY } }).catch(() => null);
  const d = row?.data as { at: number; data: GamesResponse; siblings: [string, string[]][] } | undefined;
  return d?.at ? { at: d.at, data: d.data, siblings: new Map(d.siblings) } : null;
}

async function loadList(): Promise<ListCache> {
  if (!listCache && !snapshotRead) listCache = await readSnapshot();
  const age = listCache ? Date.now() - listCache.at : Infinity;
  if (listCache && age < LIST_TTL_MS) return listCache;
  if (listCache && age < LIST_STALE_MS) {
    after(() => refreshList().catch(() => {}));
    return listCache;
  }
  return refreshList();
}

export async function getGames(): Promise<GamesResponse> {
  return (await loadList()).data;
}

async function buildList(): Promise<ListCache> {
  const now = Date.now();
  await loadLeagueCodes();
  const logos = await leagueLogos();
  const from = encodeURIComponent(new Date(now - LIVE_MS).toISOString());
  const to = encodeURIComponent(new Date(now + AHEAD_MS).toISOString());
  const events: GammaGame[] = [];
  for (let offset = 0; offset < 5000; offset += 100) {
    const page = await gamma<GammaGame[]>(`/events?tag_id=${GAMES_TAG}&active=true&closed=false&limit=100&offset=${offset}&end_date_min=${from}&end_date_max=${to}`);
    events.push(...page);
    if (page.length < 100) break;
  }

  const siblingsOf = new Map<string, GammaGame[]>();
  for (const e of events) {
    if (GAME_SLUG.test(e.slug)) continue;
    const base = e.slug.match(GAME_PREFIX)?.[0];
    if (base) siblingsOf.set(base, [...(siblingsOf.get(base) ?? []), e]);
  }
  const games = events
    .filter((e) => GAME_SLUG.test(e.slug) && !e.closed && !e.ended)
    .map((e) => build(e, siblingsOf.get(e.slug) ?? [], logos, now))
    .filter((g): g is Built => !!g && Date.parse(g.summary.startTime) > now - LIVE_MS && Date.parse(g.summary.startTime) < now + AHEAD_MS)
    .sort((a, b) => a.summary.startTime.localeCompare(b.summary.startTime));

  // Counts on the list: indexed bets on every market, plus live holders of the result markets.
  const book = await collect(games, (g) => g.moneyline, now + LIST_BUDGET_MS);
  // Combos with a pick on a game count its bettor too (indexed copy; the game page re-checks them).
  const gameOfCondition = new Map<string, string>();
  for (const g of games) for (const c of g.conditions) gameOfCondition.set(c, g.summary.slug);
  const comboWallets = new Map<string, Set<string>>();
  for (const c of (await openCombos([...gameOfCondition.keys()]).catch(() => [])).filter(alive))
    for (const l of c.legs) {
      const slug = gameOfCondition.get(fullCondition(l.c));
      if (slug && l.st === "o") comboWallets.set(slug, (comboWallets.get(slug) ?? new Set()).add(c.bettorId));
    }
  for (const g of games) tally(g, book.get(g.summary.slug)!, comboWallets.get(g.summary.slug));

  const order = new Map<string, number>(SPORTS.map((s, i) => [s.key, i]));
  const count = <K>(key: (g: Built) => K) => games.reduce((m, g) => m.set(key(g), (m.get(key(g)) ?? 0) + 1), new Map<K, number>());
  const bySport = count((g) => g.summary.sport);
  const byLeague = count((g) => g.summary.league);
  const leagues: GameLeague[] = [...byLeague.entries()]
    .map(([code, n]) => {
      const g = games.find((x) => x.summary.league === code)!.summary;
      return { code, name: g.leagueName, logo: g.leagueLogo, sport: g.sport, count: n };
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return {
    at: now,
    siblings: new Map(games.map((g) => [g.summary.slug, g.eventSlugs.slice(1)])),
    data: {
      sports: [...bySport.entries()].map(([key, n]) => ({ key, label: sportLabel(key), count: n })).sort((a, b) => (order.get(a.key) ?? 99) - (order.get(b.key) ?? 99)),
      leagues,
      games: games.map((g) => g.summary),
      updatedAt: new Date(now).toISOString(),
    },
  };
}

// ---------- one game ----------

const detailCache = new Map<string, { at: number; data: GameDetail | null }>();
const detailInflight = new Map<string, Promise<GameDetail | null>>();

/** Each outcome's share of the top bettors' money on its question (by dollars, so many tiny bets can't tip it). Biggest money first. */
function shareOfMoney(lines: (GameLine & { who: Set<string>; cost: number; shares: number })[]): GameLine[] {
  const total = new Map<string, number>();
  for (const l of lines) total.set(l.group, (total.get(l.group) ?? 0) + l.stake);
  return lines
    .map(({ who: _who, cost, shares, ...l }) => ({
      ...l,
      // The average price they paid, weighted by money (odds = 1 ÷ this): what they actually got, not today's price.
      taken: shares > 0 ? Math.min(1, cost / shares) : null,
      share: total.get(l.group) ? l.stake / total.get(l.group)! : 0,
    }))
    .sort((x, y) => y.stake - x.stake);
}

/** An older copy is shown right away (and refreshed behind it) for this long. */
const DETAIL_STALE_MS = 15 * 60_000;

function refreshGame(slug: string): Promise<GameDetail | null> {
  let p = detailInflight.get(slug);
  if (!p) {
    p = loadGame(slug)
      .then((data) => {
        detailCache.delete(slug);
        detailCache.set(slug, { at: Date.now(), data });
        if (detailCache.size > 300) detailCache.delete(detailCache.keys().next().value!);
        return data;
      })
      .finally(() => detailInflight.delete(slug));
    detailInflight.set(slug, p);
  }
  return p;
}

export async function getGame(slug: string): Promise<GameDetail | null> {
  const hit = detailCache.get(slug);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < DETAIL_TTL_MS) return hit.data;
  // A recent copy: show it now, bring it up to date after the response.
  if (hit && age < DETAIL_STALE_MS) {
    after(() => refreshGame(slug).catch(() => {}));
    return hit.data;
  }
  try {
    return await refreshGame(slug);
  } catch (e) {
    // Polymarket down or limiting us: an older copy beats an error page.
    if (hit) return hit.data;
    throw e;
  }
}

interface Who {
  name: string;
  profileImage: string | null;
  records: GameBettor["records"];
}

const PERIODS = [
  ["7d", 7],
  ["30d", 30],
  ["all", null],
] as const;

/** Name, picture and settled record in this sport for each wallet: last 7 days, last 30 days and all time. */
const recordCache = new Map<string, { at: number; who: Who }>();
/** Records only change when a bettor is re-indexed (hours apart): keep them a few minutes across game pages. */
const RECORD_TTL_MS = 10 * 60_000;

async function records(wallets: string[], sport: string): Promise<Map<string, Who>> {
  const out = new Map<string, Who>();
  const missing: string[] = [];
  for (const w of wallets) {
    const hit = recordCache.get(`${sport}:${w}`);
    if (hit && Date.now() - hit.at < RECORD_TTL_MS) out.set(w, hit.who);
    else missing.push(w);
  }
  if (missing.length) {
    for (const [w, who] of await readRecords(missing, sport)) {
      out.set(w, who);
      recordCache.set(`${sport}:${w}`, { at: Date.now(), who });
    }
    if (recordCache.size > 20_000) recordCache.clear();
  }
  return out;
}

async function readRecords(wallets: string[], sport: string): Promise<Map<string, Who>> {
  if (!wallets.length) return new Map();
  // Same windows as everywhere else in the app (lib/filters timeframeSince): days settled since now − N days.
  const since = (days: number) => Math.floor((Date.now() - days * 86400_000) / 86400_000);
  const cols = PERIODS.map(([key, days]) => {
    const f = days === null ? "" : ` FILTER (WHERE d."day" >= ${since(days)})`;
    return `COALESCE(SUM(d."bets")${f}, 0)::int AS "bets_${key}", COALESCE(SUM(d."wins")${f}, 0)::int AS "wins_${key}",
       COALESCE(SUM(d."staked")${f}, 0)::float8 AS "staked_${key}", COALESCE(SUM(d."profit")${f}, 0)::float8 AS "profit_${key}"`;
  }).join(",\n       ");
  const rows = await db.$queryRawUnsafe<Record<string, unknown>[]>(
    `SELECT b."address", b."name", b."pseudonym", b."profileImage",
       ${cols}
     FROM "Bettor" b LEFT JOIN "DailyStat" d ON d."bettorId" = b."address" AND d."sport" = $2
     WHERE b."address" = ANY($1::text[])
     GROUP BY b."address"`,
    wallets,
    sport,
  );
  return new Map(
    rows.map((r) => {
      const address = String(r.address);
      const rec = (key: string) => {
        const bets = Number(r[`bets_${key}`]);
        const staked = Number(r[`staked_${key}`]);
        const profit = Number(r[`profit_${key}`]);
        return bets > 0 ? { bets, wins: Number(r[`wins_${key}`]), profit, roi: staked ? (100 * profit) / staked : 0 } : null;
      };
      return [address, { name: displayName(r.name as string, r.pseudonym as string, address), profileImage: (r.profileImage as string) || null, records: { "7d": rec("7d"), "30d": rec("30d"), all: rec("all") } }];
    }),
  );
}

async function loadGame(slug: string): Promise<GameDetail | null> {
  if (!GAME_SLUG.test(slug)) return null;
  const now = Date.now();
  await loadLeagueCodes();
  const logos = await leagueLogos();
  const known = listCache?.siblings.get(slug);
  const slugs = [slug, ...(known ?? SIBLINGS.map((s) => `${slug}-${s}`))];
  const found = await gamma<GammaGame[]>(`/events?${slugs.map((s) => `slug=${encodeURIComponent(s)}`).join("&")}&limit=${slugs.length}`, now + 25_000);
  const e = found.find((x) => x.slug === slug);
  if (!e) return null;
  const g = build(
    e,
    found.filter((x) => x.slug !== slug),
    logos,
    now,
  );
  if (!g) return null;
  if (e.closed || e.ended) g.summary.live = false;

  // Every market of the game: who holds what. Combos with a pick on it are checked at the same time.
  const deadline = now + DETAIL_BUDGET_MS;
  const t = { gamma: Date.now() - now, collect: 0, lookups: 0, combos: 0, records: 0 };
  const combosP = openCombos(g.conditions)
    .catch(() => [])
    .then((rows) => refreshCombos(rows, deadline))
    .finally(() => (t.combos = Date.now() - now));
  const byWallet = (await collect([g], (x) => x.conditions, deadline)).get(slug)!;
  t.collect = Date.now() - now;
  // Their records don't depend on the lookups below: start reading them now.
  const recsP = records([...byWallet.keys()], g.summary.sport);

  // Exact stakes for bets we haven't indexed yet (biggest first): ask Polymarket for just those markets.
  const lookups = [...byWallet.entries()]
    .map(([wallet, hs]) => ({ wallet, missing: [...hs.values()].filter((h) => h.cost === null) }))
    .filter((x) => x.missing.length)
    .sort((x, y) => y.missing.reduce((s, h) => s + (valueOf(g, h) ?? 0), 0) - x.missing.reduce((s, h) => s + (valueOf(g, h) ?? 0), 0));
  const jobs: { wallet: string; conditions: string[] }[] = [];
  for (const l of lookups) {
    const conds = [...new Set(l.missing.map((h) => g.tokens.get(h.token)!.conditionId))];
    for (let i = 0; i < conds.length; i += PER_REQUEST) jobs.push({ wallet: l.wallet, conditions: conds.slice(i, i + PER_REQUEST) });
  }
  const queue = jobs.slice(0, MAX_LOOKUPS);
  const seen = new Map<string, string[]>();
  await Promise.all(
    Array.from({ length: 12 }, async () => {
      for (let j = queue.shift(); j; j = queue.shift()) {
        const pos = await positionsIn(j.wallet, j.conditions, deadline).catch(() => []);
        const mine = byWallet.get(j.wallet)!;
        for (const p of pos) {
          const h = mine.get(p.token_id);
          if (h && h.cost === null) h.cost = p.total_cost_usdc || p.entry_cost_usdc || p.avg_price * p.current_size;
          // The lookup returns every side they hold in these markets: the other side of a hedge shows up here.
          if (p.current_size > 0) (seen.get(j.wallet) ?? seen.set(j.wallet, []).get(j.wallet)!).push(p.token_id);
        }
      }
    }),
  );

  for (const [wallet, tokens] of seen) dropHedges(g, byWallet.get(wallet)!, tokens);
  for (const [wallet, mine] of byWallet) if (!mine.size) byWallet.delete(wallet);
  t.lookups = Date.now() - now;

  // Combos with a pick on this game, checked against Polymarket now.
  const combos = await combosP;
  const combosOf = new Map<string, GameCombo[]>();
  for (const c of combos) {
    const mineHere = c.legs.filter((l) => g.tokens.has(l.tok));
    if (!mineHere.length) continue;
    const combo: GameCombo = {
      here: mineHere.map((l) => {
        const t = g.tokens.get(l.tok)!;
        return { market: t.market, selection: t.selection, side: t.side };
      }),
      others: c.legs.filter((l) => !g.tokens.has(l.tok)).map((l) => ({ selection: l.sel, event: l.ev, status: l.st })),
      against: c.against,
      stake: c.cost,
      payout: c.shares,
    };
    combosOf.set(c.bettorId, [...(combosOf.get(c.bettorId) ?? []), combo]);
  }
  for (const list of combosOf.values()) list.sort((x, y) => y.stake - x.stake);

  tally(g, byWallet, new Set(combosOf.keys()));
  const recs = await recsP;
  const extra = [...combosOf.keys()].filter((w) => !recs.has(w));
  if (extra.length) for (const [w, r] of await records(extra, g.summary.sport)) recs.set(w, r);
  t.records = Date.now() - now;
  console.log(`[games] ${slug} ms gamma ${t.gamma} collect ${t.collect} lookups ${t.lookups} combos ${t.combos} records ${t.records} (${byWallet.size} wallets)`);
  const lines = new Map<string, GameLine & { who: Set<string>; cost: number; shares: number }>();
  const bettors: GameBettor[] = [];
  for (const address of new Set([...byWallet.keys(), ...combosOf.keys()])) {
    const list = [...(byWallet.get(address)?.values() ?? [])].filter((h) => real(g, h));
    const mineCombos = combosOf.get(address) ?? [];
    const r = recs.get(address);
    if ((!list.length && !mineCombos.length) || !r) continue;
    const bets: GameBet[] = list
      .map((h) => {
        const t = g.tokens.get(h.token)!;
        const value = valueOf(g, h);
        return { market: t.market, selection: t.selection, side: t.side, stake: h.cost, value, price: h.cost !== null && h.shares > 0 ? Math.min(1, h.cost / h.shares) : null };
      })
      .sort((x, y) => (y.stake ?? y.value ?? 0) - (x.stake ?? x.value ?? 0));
    // One line per outcome; outcomes of the same yes/no question share a group (Over 2.5 / Under 2.5).
    for (const h of list) {
      const t = g.tokens.get(h.token)!;
      const line = lines.get(h.token) ?? { market: t.market, selection: t.selection, side: t.side, group: t.conditionId, price: t.price, taken: null, bettors: 0, stake: 0, share: 0, who: new Set<string>(), cost: 0, shares: 0 };
      if (!line.who.has(address)) {
        line.who.add(address);
        line.bettors++;
      }
      line.stake += h.cost ?? valueOf(g, h) ?? 0;
      if (h.cost !== null && h.shares > 0) {
        line.cost += h.cost;
        line.shares += h.shares;
      }
      lines.set(h.token, line);
    }
    bettors.push({
      address,
      name: r.name,
      profileImage: r.profileImage,
      records: r.records,
      stake: bets.reduce((s, b) => s + (b.stake ?? b.value ?? 0), 0) + mineCombos.reduce((s, c) => s + c.stake, 0),
      side: sideOfWallet(g, list),
      bets,
      combos: mineCombos,
    });
  }
  // Most profitable in this sport (all time) first; people with no record in it yet go last, biggest stake first.
  bettors.sort((x, y) => (y.records.all ? 1 : 0) - (x.records.all ? 1 : 0) || (y.records.all?.profit ?? 0) - (x.records.all?.profit ?? 0) || y.stake - x.stake);

  // Keep the list's count in step with what this page shows.
  const row = listCache?.data.games.find((x) => x.slug === slug);
  if (row) Object.assign(row, { topCount: g.summary.topCount, split: g.summary.split });

  return {
    ...g.summary,
    bettors,
    lines: shareOfMoney([...lines.values()]),
    updatedAt: new Date(now).toISOString(),
  };
}
