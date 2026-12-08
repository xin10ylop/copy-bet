import { GAME_OVER_MS, eventMeta } from "./indexer";
import { toBookmakerBet, type BookBet } from "@/lib/betFormat";

/** Adds a bookmaker-style `bet` ({ selection, market, event }) to each item, using the game's title (fetched if we don't have it yet). */
export async function withBook<T extends { title: string; outcome: string; eventSlug: string; sport?: string | null; outcomeIndex?: number | null }>(items: T[]): Promise<(T & { bet: BookBet })[]> {
  const slugs = [...new Set(items.map((i) => i.eventSlug).filter(Boolean))];
  const metas = slugs.length ? await eventMeta(slugs).catch(() => new Map<string, { title: string | null }>()) : new Map<string, { title: string | null }>();
  return items.map((i) => ({ ...i, bet: toBookmakerBet(i.title, i.outcome, metas.get(i.eventSlug)?.title, i.sport ?? undefined, i.outcomeIndex) }));
}

/**
 * Prisma filter for open bets that are still live picks: futures, games not started yet, or games under way.
 * A game that kicked off more than GAME_OVER_MS ago is waiting for a result, not open.
 */
export function liveOpenWhere() {
  return { OR: [{ timing: "futures" }, { gameStartAt: null }, { gameStartAt: { gte: new Date(Date.now() - GAME_OVER_MS) } }] };
}

/** Removes hedges: when someone holds both sides of one market, neither side is a pick. */
export function dropHedges<T extends { eventSlug: string; title: string; outcomeIndex: number | null }>(rows: T[]): T[] {
  const sides = new Map<string, Set<number | null>>();
  for (const r of rows) sides.set(`${r.eventSlug}|${r.title}`, (sides.get(`${r.eventSlug}|${r.title}`) ?? new Set()).add(r.outcomeIndex));
  return rows.filter((r) => (sides.get(`${r.eventSlug}|${r.title}`)?.size ?? 1) === 1);
}
