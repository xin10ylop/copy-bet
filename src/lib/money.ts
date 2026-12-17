// "Where the money is" on a game: for each market, the side that holds most of the top bettors' money.
//
// Why money and not heads: ten people with $1 each on a long shot shouldn't look like a trend.
// Why heads are shown too: one person with $30,000 isn't a trend either. So a market needs MIN_BETTORS
// different bettors to be listed, and a side that is mostly one person's money says so.

/** A market needs this many different bettors to be listed (unless the game has no such market). */
const MIN_BETTORS = 3;
/** One bettor holding this much of a side's money: say so. */
const ONE_BETTOR = 0.6;
/** A side at or above this price is as good as decided (a live game's "Over 0.5" after a goal): not news. */
const DECIDED = 0.97;
const MAX_MARKETS = 8;

/** One bettor's money on one outcome. */
export interface Stake {
  wallet: string;
  conditionId: string;
  token: string;
  /** Outcomes that compete with each other share a group: the two sides of a market, or home / draw / away. */
  group: string;
  market: string;
  selection: string;
  /** Current price, 0–1. */
  price: number | null;
  usd: number;
}

/** The side with the most money in one market. */
export interface MoneyLine {
  market: string;
  selection: string;
  /** Share of the market's money on this side, 0–1. */
  share: number;
  /** USD on this side. */
  stake: number;
  bettors: number;
  /** Bettors on the other side(s) of the same market. */
  against: number;
  /** Most of this side's money is one bettor's. */
  mostlyOne: boolean;
}

export function moneyLines(stakes: Stake[]): MoneyLine[] {
  // Someone holding both sides of one market isn't backing either.
  const held = new Map<string, Set<string>>();
  const key = (s: Stake) => `${s.wallet}|${s.conditionId}`;
  for (const s of stakes) held.set(key(s), (held.get(key(s)) ?? new Set()).add(s.token));

  type Side = { market: string; selection: string; price: number | null; usd: number; by: Map<string, number> };
  const groups = new Map<string, Map<string, Side>>();
  for (const s of stakes) {
    if (!(s.usd > 0) || held.get(key(s))!.size > 1) continue;
    const sides = groups.get(s.group) ?? new Map<string, Side>();
    const side = sides.get(s.token) ?? { market: s.market, selection: s.selection, price: s.price, usd: 0, by: new Map() };
    side.usd += s.usd;
    side.by.set(s.wallet, (side.by.get(s.wallet) ?? 0) + s.usd);
    sides.set(s.token, side);
    groups.set(s.group, sides);
  }

  const markets = [...groups.values()].map((sides) => {
    const list = [...sides.values()].sort((a, b) => b.usd - a.usd || b.by.size - a.by.size);
    const [top, ...rest] = list;
    const total = list.reduce((t, x) => t + x.usd, 0);
    const others = new Set(rest.flatMap((x) => [...x.by.keys()]).filter((w) => !top.by.has(w)));
    return {
      total,
      people: top.by.size + others.size,
      decided: (top.price ?? 0) >= DECIDED,
      line: {
        market: top.market,
        selection: top.selection,
        share: top.usd / total,
        stake: top.usd,
        bettors: top.by.size,
        against: others.size,
        mostlyOne: top.by.size > 1 && Math.max(...top.by.values()) / top.usd >= ONE_BETTOR,
      },
    };
  });
  const open = markets.filter((m) => !m.decided);
  const shared = open.filter((m) => m.people >= MIN_BETTORS);
  const ranked = (shared.length ? shared : open).sort((a, b) => b.total - a.total).map((m) => m.line);
  // The biggest line of each kind of bet first (result, spread, total…), then the other lines of the same
  // kinds: spread +5.5 followed by spread +6.5 tells a bettor less than the spread and the total.
  const seen = new Set<string>();
  const first = ranked.filter((l) => !seen.has(l.market) && seen.add(l.market));
  return [...first, ...ranked.filter((l) => !first.includes(l))].slice(0, MAX_MARKETS);
}
