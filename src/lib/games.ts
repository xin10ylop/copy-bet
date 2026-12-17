// Games tab: shared types (used by the server and the app).

export type Side = "a" | "b" | "draw";

export interface GameTeam {
  name: string;
  /** Short club name, e.g. "Atlético". */
  short: string;
  logo: string | null;
  color: string | null;
}

export interface GameSummary {
  slug: string;
  /** Polymarket league code, e.g. "nba". */
  league: string;
  leagueName: string;
  leagueLogo: string | null;
  /** Sport key (lib/sports.ts), e.g. "basketball". */
  sport: string;
  startTime: string;
  live: boolean;
  teams: [GameTeam, GameTeam];
  /** Market odds (0–1) for each side; draw only for three-way markets. */
  odds: { a: number | null; b: number | null; draw: number | null };
  /** Top bettors with money on this game right now, on any market. */
  topCount: number;
  /** How many of them back each side to win. The rest are only on other markets, or on both sides. */
  split: { a: number; b: number; draw: number };
}

/** One bet a bettor holds on the game. */
export interface GameBet {
  /** Market in plain words: "Moneyline", "Spread", "Total points", "Player points"… */
  market: string;
  /** What they're on: "Lakers to win", "Over 220.5", "LeBron James Over 25.5"… */
  selection: string;
  /** Set for bets on a team (or the draw) to win. */
  side: Side | null;
  /** USD paid for the shares still held (null when Polymarket didn't tell us). */
  stake: number | null;
  /** What the shares are worth at today's price. */
  value: number | null;
  /** Average price paid, 0–1. */
  price: number | null;
}

export interface GameRecord {
  bets: number;
  wins: number;
  profit: number;
  /** Percent. */
  roi: number;
}

/** A combo with a pick on this game: one bet on several picks that pays only if every pick wins. */
export interface GameCombo {
  /** Its picks on this game ("Al Hilal to win"). */
  here: { market: string; selection: string; side: Side | null }[];
  /** Its other picks, in other games. */
  others: { selection: string; event: string; status: "w" | "l" | "v" | "o" }[];
  /** True when they bet that at least one pick fails. */
  against: boolean;
  /** USD paid. */
  stake: number;
  /** What it pays if it wins. */
  payout: number;
}

export interface GameBettor {
  address: string;
  name: string;
  profileImage: string | null;
  /** Their settled record in this game's sport: last 7 days, last 30 days, all time. Null when no settled bets in that period. */
  records: Record<"7d" | "30d" | "all", GameRecord | null>;
  /** Total USD on this game: the stake where known, else today's value; combos included. */
  stake: number;
  /** Set when every win bet they hold is on one side. */
  side: Side | null;
  bets: GameBet[];
  combos: GameCombo[];
}

/** One outcome of one market, with how many top bettors are on it. */
/**
 * Bets bought at this price or higher (odds 1.03 or shorter) aren't counted anywhere: buying an outcome at
 * 97¢+ collects on a result that's as good as settled. It isn't a prediction, and it would inflate win rates.
 */
export const SURE_PRICE = 0.97;

/** One outcome the top bettors hold on this game, e.g. "Under 2.5" in "Total goals". */
export interface GameLine {
  market: string;
  selection: string;
  side: Side | null;
  /** The yes/no question it belongs to; outcomes in one group are each other's opposite. */
  group: string;
  /** Current price 0–1 (odds = 1 ÷ price). Near 0 or 1 in a live game means it's already decided. */
  price: number | null;
  /** Average price the top bettors paid, weighted by money; null when no stake is known. */
  taken: number | null;
  bettors: number;
  /** Top bettors' money on it, USD. */
  stake: number;
  /** Its share of the top bettors' money on its question, 0–1. */
  share: number;
}

export interface GameDetail extends GameSummary {
  bettors: GameBettor[];
  lines: GameLine[];
  updatedAt: string;
}

export interface GameSport {
  key: string;
  label: string;
  count: number;
}

export interface GameLeague {
  code: string;
  name: string;
  logo: string | null;
  sport: string;
  count: number;
}

export interface GamesResponse {
  sports: GameSport[];
  leagues: GameLeague[];
  games: GameSummary[];
  updatedAt: string;
}

/** Display name for a side. */
export function sideName(g: Pick<GameSummary, "teams">, side: Side): string {
  return side === "draw" ? "Draw" : g.teams[side === "a" ? 0 : 1].short;
}
