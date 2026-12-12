// Games tab: upcoming games in the main leagues, and which of our top bettors have money on each.
//
// "Top bettor" = the same bar as a ranked bettor in Discover, in the game's sport, all time:
// 30+ settled bets, 5+ wins, $1,000+ staked, in profit, not a market maker.
// Who's on a game comes from two places, merged: the open bets we already index for tracked bettors,
// and Polymarket's list of the biggest holders of each moneyline outcome (which also catches bets
// placed since a bettor was last indexed).

import { db } from "./db";
import { gamma, holders, positionsIn, displayName } from "../polymarket";
import { classifySlug, loadLeagueCodes } from "../sports";
import { toBookmakerBet } from "../betFormat";
import { DEFAULT_MIN_BETS, MIN_WINS } from "../filters";
import { MIN_STAKED } from "./stats";
import { liveOpenWhere } from "./bets";
import { GAME_LEAGUES, type GameBettor, type GameDetail, type GameSummary, type GameTeam, type GamesResponse, type Side } from "../games";

/** Games starting within this window are listed. */
const AHEAD_MS = 48 * 3600_000;
/** A game that started less than this long ago (and hasn't ended) is shown as live. */
const LIVE_MS = 3.5 * 3600_000;
const LIST_TTL_MS = 90_000;
const DETAIL_TTL_MS = 60_000;
const GAME_SLUG = /^[a-z0-9]+-[a-z0-9]+-[a-z0-9]+-\d{4}-\d{2}-\d{2}$/;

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
  side: Side | null;
  label: string;
  conditionId: string;
}

interface Built {
  summary: GameSummary;
  title: string;
  tokens: Map<string, TokenInfo>;
  conditions: string[];
  /** Win label for each side, e.g. "Atlético to win". */
  sideLabel: Partial<Record<Side, string>>;
}

interface Holding {
  token: string;
  shares: number;
  cost: number | null;
  info: TokenInfo;
}

// ---------- league metadata (series ids and logos) ----------

let leagueMeta: { at: number; byCode: Map<string, { series: string; image: string | null }> } | null = null;

async function leagues() {
  if (leagueMeta && Date.now() - leagueMeta.at < 6 * 3600_000) return leagueMeta.byCode;
  const rows = await gamma<{ sport: string; series?: string; image?: string }[]>("/sports");
  const byCode = new Map(rows.filter((r) => r.series).map((r) => [r.sport.toLowerCase(), { series: String(r.series), image: r.image || null }]));
  leagueMeta = { at: Date.now(), byCode };
  return byCode;
}

// ---------- building a game from a Gamma event ----------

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

function build(e: GammaGame, leagueName: string, leagueLogo: string | null, now: number): Built | null {
  if (!GAME_SLUG.test(e.slug) || !e.startTime || (e.teams?.length ?? 0) !== 2) return null;
  const league = e.slug.split("-")[0];
  const sport = classifySlug(e.slug)?.sport ?? "other";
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

  const tokens = new Map<string, TokenInfo>();
  const conditions: string[] = [];
  const odds: GameSummary["odds"] = { a: null, b: null, draw: null };
  const sideLabel: Built["sideLabel"] = {};
  const winLabel = (s: Side) => (s === "draw" ? "Draw" : `${teams[s === "a" ? 0 : 1].short} to win`);
  for (const m of e.markets ?? []) {
    if (m.sportsMarketType !== "moneyline") continue;
    const outcomes = arr(m.outcomes);
    const prices = arr(m.outcomePrices).map(Number);
    const ids = arr(m.clobTokenIds);
    if (outcomes.length !== 2 || ids.length !== 2) continue;
    conditions.push(m.conditionId);
    if (norm(outcomes[0]) === "yes") {
      // three-way football: one Yes/No market per team and one for the draw
      const side = sideOf(m.groupItemTitle || m.question || "");
      if (!side) continue;
      odds[side] = Number.isFinite(prices[0]) ? prices[0] : null;
      sideLabel[side] = winLabel(side);
      tokens.set(ids[0], { side, label: winLabel(side), conditionId: m.conditionId });
      // "No" on one team is a double chance on the other team or the draw
      tokens.set(ids[1], { side: null, label: side === "draw" ? "Either team to win" : `${teams[side === "a" ? 1 : 0].short} or draw`, conditionId: m.conditionId });
    } else {
      // two-way: the outcomes are the teams
      outcomes.forEach((o, i) => {
        const side = sideOf(o);
        if (!side) return;
        odds[side] = Number.isFinite(prices[i]) ? prices[i] : null;
        sideLabel[side] = winLabel(side);
        tokens.set(ids[i], { side, label: winLabel(side), conditionId: m.conditionId });
      });
    }
  }

  return {
    title: e.title,
    tokens,
    conditions,
    sideLabel,
    summary: {
      slug: e.slug,
      league,
      leagueName,
      leagueLogo,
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

// ---------- who's on it ----------

interface TopStats {
  name: string;
  profileImage: string | null;
  profit: number;
  roi: number;
  bets: number;
}

/** Of these wallets, the ones that rank as top bettors in this sport, with their record in it. */
async function topBettors(wallets: string[], sport: string): Promise<Map<string, TopStats>> {
  if (!wallets.length) return new Map();
  const rows = await db.$queryRawUnsafe<Record<string, unknown>[]>(
    `SELECT b."address", b."name", b."pseudonym", b."profileImage",
       SUM(d."bets")::int AS "bets", SUM(d."wins")::int AS "wins",
       SUM(d."staked")::float8 AS "staked", SUM(d."profit")::float8 AS "profit"
     FROM "Bettor" b JOIN "DailyStat" d ON d."bettorId" = b."address"
     WHERE b."address" = ANY($1::text[]) AND b."isMarketMaker" = false AND b."historyTruncated" = false AND d."sport" = $2
     GROUP BY b."address"
     HAVING SUM(d."bets") >= $3 AND SUM(d."wins") >= $4 AND SUM(d."staked") >= $5 AND SUM(d."profit") > 0`,
    wallets,
    sport,
    DEFAULT_MIN_BETS,
    MIN_WINS,
    MIN_STAKED,
  );
  return new Map(
    rows.map((r) => {
      const staked = Number(r.staked);
      const profit = Number(r.profit);
      const address = String(r.address);
      return [address, { name: displayName(r.name as string, r.pseudonym as string, address), profileImage: (r.profileImage as string) || null, profit, roi: staked ? (100 * profit) / staked : 0, bets: Number(r.bets) }];
    }),
  );
}

/** Every wallet's holdings on each game: our indexed open bets plus Polymarket's top holders. */
async function holdingsFor(games: Built[]): Promise<Map<string, Map<string, Holding[]>>> {
  const out = new Map<string, Map<string, Holding[]>>(games.map((g) => [g.summary.slug, new Map()]));
  const add = (slug: string, wallet: string, h: Holding) => {
    const byWallet = out.get(slug)!;
    const list = byWallet.get(wallet) ?? [];
    if (!list.some((x) => x.token === h.token)) list.push(h);
    byWallet.set(wallet, list);
  };

  const bySlug = new Map(games.map((g) => [g.summary.slug, g]));
  const rows = await db.openPosition.findMany({
    where: { eventSlug: { in: [...bySlug.keys()] }, ...liveOpenWhere() },
    select: { id: true, bettorId: true, eventSlug: true, title: true, outcome: true, outcomeIndex: true, cost: true, size: true, sport: true },
  });
  for (const r of rows) {
    const g = bySlug.get(r.eventSlug)!;
    const token = r.id.slice(r.id.indexOf(":") + 1);
    const info = g.tokens.get(token) ?? { side: null, label: toBookmakerBet(r.title, r.outcome, g.title, r.sport, r.outcomeIndex).selection, conditionId: "" };
    add(r.eventSlug, r.bettorId, { token, shares: r.size, cost: r.cost, info });
  }

  // Polymarket's holder lists, a few games at a time.
  const queue = games.filter((g) => g.conditions.length);
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let g = queue.shift(); g; g = queue.shift()) {
        const list = await holders(g.conditions, 50).catch(() => []);
        for (const h of list) {
          const info = g.tokens.get(h.token_id);
          if (info && h.amount > 0) add(g.summary.slug, h.proxy_wallet.toLowerCase(), { token: h.token_id, shares: h.amount, cost: null, info });
        }
      }
    }),
  );
  return out;
}

interface Pick {
  address: string;
  stats: TopStats;
  side: Side | null;
  label: string;
  holdings: Holding[];
}

/** Each top bettor's pick on a game. Someone holding both teams is hedged: that's no pick, so they're left out. */
function picksOn(g: Built, byWallet: Map<string, Holding[]>, top: Map<string, TopStats>): Pick[] {
  const picks: Pick[] = [];
  for (const [address, hs] of byWallet) {
    const stats = top.get(address);
    if (!stats) continue;
    const sides = new Set(hs.map((h) => h.info.side).filter((s): s is Side => s !== null));
    if (sides.size > 1) continue;
    const side = sides.size ? [...sides][0] : null;
    const mine = side ? hs.filter((h) => h.info.side === side) : hs;
    const biggest = [...mine].sort((x, y) => (y.cost ?? y.shares) - (x.cost ?? x.shares))[0];
    picks.push({ address, stats, side, label: side ? (g.sideLabel[side] ?? biggest.info.label) : biggest.info.label, holdings: mine });
  }
  return picks.sort((x, y) => y.stats.profit - x.stats.profit);
}

async function assess(games: Built[]): Promise<Map<string, Pick[]>> {
  const holdings = await holdingsFor(games);
  const sports = [...new Set(games.map((g) => g.summary.sport))];
  const top = new Map<string, Map<string, TopStats>>();
  await Promise.all(
    sports.map(async (sport) => {
      const wallets = new Set<string>();
      for (const g of games) if (g.summary.sport === sport) for (const w of holdings.get(g.summary.slug)!.keys()) wallets.add(w);
      top.set(sport, await topBettors([...wallets], sport));
    }),
  );
  const out = new Map<string, Pick[]>();
  for (const g of games) {
    const picks = picksOn(g, holdings.get(g.summary.slug)!, top.get(g.summary.sport)!);
    g.summary.topCount = picks.length;
    g.summary.split = { a: 0, b: 0, draw: 0 };
    for (const p of picks) if (p.side) g.summary.split[p.side]++;
    out.set(g.summary.slug, picks);
  }
  return out;
}

// ---------- public ----------

let listCache: { at: number; data: GamesResponse } | null = null;
let listInflight: Promise<GamesResponse> | null = null;

export function getGames(): Promise<GamesResponse> {
  if (listCache && Date.now() - listCache.at < LIST_TTL_MS) return Promise.resolve(listCache.data);
  listInflight ??= loadGames()
    .then((data) => {
      listCache = { at: Date.now(), data };
      return data;
    })
    .finally(() => (listInflight = null));
  return listInflight;
}

async function loadGames(): Promise<GamesResponse> {
  const now = Date.now();
  await loadLeagueCodes();
  const meta = await leagues();
  const since = new Date(now - LIVE_MS).toISOString();
  const lists = await Promise.all(
    GAME_LEAGUES.map(async (l) => {
      const m = meta.get(l.code);
      if (!m) return [];
      const events = await gamma<GammaGame[]>(`/events?series_id=${m.series}&active=true&closed=false&limit=100&end_date_min=${encodeURIComponent(since)}`).catch(() => []);
      return events
        .filter((e) => !e.closed && !e.ended && e.slug.startsWith(`${l.code}-`))
        .map((e) => build(e, l.name, m.image, now))
        .filter((g): g is Built => !!g && Date.parse(g.summary.startTime) > now - LIVE_MS && Date.parse(g.summary.startTime) < now + AHEAD_MS);
    }),
  );
  const games = lists.flat().sort((a, b) => a.summary.startTime.localeCompare(b.summary.startTime));
  await assess(games);
  return {
    leagues: GAME_LEAGUES.map((l) => ({ ...l, logo: meta.get(l.code)?.image ?? null, count: games.filter((g) => g.summary.league === l.code).length })).filter((l) => l.count > 0),
    games: games.map((g) => g.summary),
    updatedAt: new Date(now).toISOString(),
  };
}

const detailCache = new Map<string, { at: number; data: GameDetail | null }>();

export async function getGame(slug: string): Promise<GameDetail | null> {
  const hit = detailCache.get(slug);
  if (hit && Date.now() - hit.at < DETAIL_TTL_MS) return hit.data;
  const data = await loadGame(slug);
  detailCache.set(slug, { at: Date.now(), data });
  if (detailCache.size > 300) detailCache.delete(detailCache.keys().next().value!);
  return data;
}

async function loadGame(slug: string): Promise<GameDetail | null> {
  if (!GAME_SLUG.test(slug)) return null;
  const now = Date.now();
  await loadLeagueCodes();
  const meta = await leagues();
  const [e] = await gamma<GammaGame[]>(`/events?slug=${encodeURIComponent(slug)}`);
  if (!e) return null;
  const code = slug.split("-")[0];
  const league = GAME_LEAGUES.find((l) => l.code === code);
  const g = build(e, league?.name ?? code.toUpperCase(), meta.get(code)?.image ?? null, now);
  if (!g) return null;
  if (e.closed || e.ended) g.summary.live = false;
  const picks = (await assess([g])).get(slug)!;

  // What each of them staked. Our indexed bets have the exact cost; for the rest, ask Polymarket (just these markets).
  const queue = picks.filter((p) => p.holdings.some((h) => h.cost === null));
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let p = queue.shift(); p; p = queue.shift()) {
        const pos = await positionsIn(p.address, g.conditions).catch(() => []);
        for (const h of p.holdings) {
          if (h.cost !== null) continue;
          const match = pos.find((x) => x.token_id === h.token);
          if (match) h.cost = (match.entry_cost_usdc ?? match.avg_price * match.current_size) + (match.entry_fees_usdc ?? 0);
        }
      }
    }),
  );

  const bettors: GameBettor[] = picks.map((p) => {
    const known = p.holdings.filter((h) => h.cost !== null);
    const stake = known.length ? known.reduce((s, h) => s + h.cost!, 0) : null;
    const shares = known.reduce((s, h) => s + h.shares, 0);
    return { address: p.address, name: p.stats.name, profileImage: p.stats.profileImage, profit: p.stats.profit, roi: p.stats.roi, bets: p.stats.bets, side: p.side, pick: p.label, stake, price: stake && shares ? Math.min(1, stake / shares) : null };
  });
  return { ...g.summary, bettors, updatedAt: new Date(now).toISOString() };
}
