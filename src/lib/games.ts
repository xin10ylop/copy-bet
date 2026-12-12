// Games tab: shared types and the leagues it covers (used by the server and the app).

export type Side = "a" | "b" | "draw";

export interface League {
  /** Polymarket league code, e.g. "lal". */
  code: string;
  name: string;
  short: string;
}

/** Leagues shown in the Games tab, in display order. Polymarket's series ids are read at runtime from gamma /sports. */
export const GAME_LEAGUES: League[] = [
  { code: "epl", name: "Premier League", short: "Premier" },
  { code: "lal", name: "LaLiga", short: "LaLiga" },
  { code: "ucl", name: "Champions League", short: "UCL" },
  { code: "nba", name: "NBA", short: "NBA" },
  { code: "sea", name: "Serie A", short: "Serie A" },
  { code: "bun", name: "Bundesliga", short: "Bundesliga" },
  { code: "fl1", name: "Ligue 1", short: "Ligue 1" },
  { code: "uel", name: "Europa League", short: "UEL" },
  { code: "nfl", name: "NFL", short: "NFL" },
  { code: "nhl", name: "NHL", short: "NHL" },
  { code: "mls", name: "MLS", short: "MLS" },
];

export interface GameTeam {
  name: string;
  /** Short club name, e.g. "Atlético". */
  short: string;
  logo: string | null;
  color: string | null;
}

export interface GameSummary {
  slug: string;
  league: string;
  leagueName: string;
  leagueLogo: string | null;
  sport: string;
  startTime: string;
  live: boolean;
  teams: [GameTeam, GameTeam];
  /** Market odds (0–1) for each side; draw only for three-way markets. */
  odds: { a: number | null; b: number | null; draw: number | null };
  /** Top bettors with money on this game right now. */
  topCount: number;
  /** How many of them back each side (moneyline). The rest are on other markets or both sides. */
  split: { a: number; b: number; draw: number };
}

export interface GameBettor {
  address: string;
  name: string;
  profileImage: string | null;
  /** Their record in this sport: profit, ROI and bets, all time. */
  profit: number;
  roi: number;
  bets: number;
  side: Side | null;
  /** What they're on, in plain words: "Atlético to win", "Draw", "Over 2.5". */
  pick: string;
  /** USD staked on this game (null when Polymarket didn't tell us). */
  stake: number | null;
  /** Average price paid for the pick, 0–1. */
  price: number | null;
}

export interface GameDetail extends GameSummary {
  bettors: GameBettor[];
  updatedAt: string;
}

export interface GamesResponse {
  leagues: (League & { logo: string | null; count: number })[];
  games: GameSummary[];
  updatedAt: string;
}

/** Display name for a side. */
export function sideName(g: Pick<GameSummary, "teams">, side: Side): string {
  return side === "draw" ? "Draw" : g.teams[side === "a" ? 0 : 1].short;
}
