import { db } from "./db";
import { bettorStats, landingStats } from "./stats";
import { dropHedges, liveOpenWhere, withBook } from "./bets";
import type { PhoneAlert, PhoneBettor, PhoneCompare } from "@/components/landing/HeroPhone";

/** The featured bettor's best sport vs the rest of their bets, over the last 30 days (the same window as every other number shown). */
export interface CompareExample {
  name: string;
  address: string;
  sport: string;
  sportRoi: number;
  sportBets: number;
  otherRoi: number;
  otherBets: number;
}

export interface LandingData {
  tracked: number;
  perSport: Record<string, { bettors: number; bets: number; best: number }>;
  topProfit30d: number | null;
  /** Bettors up over the last 30 days and their combined profit (real data). */
  winners30d: { count: number; profit: number };
  /** bettors[0] is the featured bettor; alert is their newest open bet; compare is their 30-day split. */
  phone: { bettors: PhoneBettor[]; alert: PhoneAlert | null; compare: PhoneCompare | null };
  compare: CompareExample | null;
}

let cache: { at: number; data: LandingData } | null = null;

/** A featured bet must be recent: placed in the last FRESH_MS. */
const FRESH_MS = 72 * 3600_000;
/** Both sides of a split need this many settled bets in the 30 days to be worth comparing. */
const SPLIT_MIN_BETS = 30;

type Pos = Awaited<ReturnType<typeof db.openPosition.findMany>>[number];

const toAlert = (p: Pos & { bet: { selection: string; market: string; event: string } }): PhoneAlert => ({
  league: p.league,
  title: p.bet.event || p.title,
  outcome: p.bet.selection,
  market: p.bet.market,
  price: p.avgPrice,
  usd: p.cost,
  placedAt: p.entryAt.toISOString(),
});

/** Their newest live pick from the last 72 hours at sensible odds (not a hedge, not a game that's over). */
async function freshPick(address: string) {
  const rows = await db.openPosition.findMany({
    where: { bettorId: address, avgPrice: { gt: 0.2, lt: 0.85 }, entryAt: { gte: new Date(Date.now() - FRESH_MS) }, ...liveOpenWhere() },
    orderBy: { entryAt: "desc" },
    take: 12,
  });
  // dropHedges needs every side they hold, so check against all of their live positions in those markets
  const all = await db.openPosition.findMany({ where: { bettorId: address, eventSlug: { in: rows.map((r) => r.eventSlug) } } });
  const ok = new Set(dropHedges(all).map((r) => r.id));
  return rows.find((r) => ok.has(r.id)) ?? null;
}

/** Their best sport vs everything else over the last 30 days, when both sides have enough bets to mean something. */
async function split30d(address: string) {
  const s = await bettorStats(address, { sports: [], timing: [], timeframe: "30d" });
  const best = s.sports.filter((x) => x.bets >= SPLIT_MIN_BETS).sort((a, z) => z.roi - a.roi)[0];
  if (!best) return null;
  const otherBets = s.bets - best.bets;
  const otherStaked = s.staked - best.staked;
  if (otherBets < SPLIT_MIN_BETS || otherStaked <= 0) return null;
  const otherRoi = (100 * (s.profit - best.profit)) / otherStaked;
  return { sport: best.sport, sportRoi: best.roi, sportBets: best.bets, otherRoi, otherBets };
}

/**
 * Everything on the landing page (and in onboarding) comes from real, indexed Polymarket data, all from the
 * last 30 days, computed once here so the same bettor never shows two different numbers. Cached 5 minutes.
 */
export async function getLandingData(): Promise<LandingData> {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache.data;
  try {
    const { tracked, perSport, top, winners30d } = await landingStats();
    // The featured bettor: this month's best who has a fresh pick to show, preferring one whose record differs by sport.
    let star: (typeof top)[number] | null = null;
    let pick: Pos | null = null;
    let split: Awaited<ReturnType<typeof split30d>> = null;
    for (const b of top) {
      const p = await freshPick(b.address);
      if (!p) continue;
      const sp = await split30d(b.address);
      if (!star) [star, pick, split] = [b, p, sp];
      if (sp && sp.sportRoi - sp.otherRoi > 5) {
        [star, pick, split] = [b, p, sp];
        break;
      }
    }
    star ??= top[0] ?? null;
    const ordered = star ? [star, ...top.filter((b) => b.address !== star!.address)] : top;
    const phoneBettors: PhoneBettor[] = ordered.slice(0, 4).map((b) => ({
      address: b.address,
      name: b.name,
      profileImage: b.profileImage,
      roi: b.roi,
      profit: b.profit,
      winRate: b.winRate,
      bets: b.bets,
      sport: b.topSports[0]?.sport ?? "other",
    }));
    const alert = pick ? toAlert((await withBook([pick]))[0]) : null;
    const compare: CompareExample | null = star && split ? { name: star.name, address: star.address, ...split } : null;
    const data: LandingData = {
      tracked,
      winners30d,
      perSport,
      topProfit30d: top[0]?.profit ?? null,
      phone: { bettors: phoneBettors, alert, compare: split },
      compare,
    };
    cache = { at: Date.now(), data };
    return data;
  } catch {
    return { tracked: 0, winners30d: { count: 0, profit: 0 }, perSport: {}, topProfit30d: null, phone: { bettors: [], alert: null, compare: null }, compare: null };
  }
}
