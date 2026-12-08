import { db } from "@/lib/server/db";
import { getUser } from "@/lib/server/session";
import * as pm from "@/lib/polymarket";
import { classifyWithMeta, loadLeagueCodes } from "@/lib/sports";
import { timingFor } from "@/lib/filters";
import { eventMeta } from "@/lib/server/indexer";
import { withBook } from "@/lib/server/bets";

// Recent bets from everyone in the user's portfolio, newest first.
// Reads Polymarket directly (short cache) so the feed is live even before the worker runs.
const cache = new Map<string, { at: number; trades: pm.Trade[] }>();

async function recentTrades(address: string) {
  const hit = cache.get(address);
  if (hit && Date.now() - hit.at < 20_000) return hit.trades;
  const trades = await pm.trades(address, 60).catch(() => hit?.trades ?? []);
  cache.set(address, { at: Date.now(), trades });
  return trades;
}

/** Fills of one bet arrive as several trades seconds apart: trades on the same pick within this window are one bet. */
const GROUP_MS = 30 * 60_000;

export async function GET() {
  const user = await getUser();
  if (!user) return Response.json({ items: [] });
  await loadLeagueCodes();
  const follows = await db.follow.findMany({ where: { userId: user.id }, include: { bettor: true } });
  const lists = await Promise.all(follows.map(async (f) => ({ f, trades: await recentTrades(f.bettorId) })));
  const meta = await eventMeta(lists.flatMap((l) => l.trades.map((t) => t.event_slug))).catch(() => new Map());
  const items = lists
    .flatMap(({ f, trades }) => {
      // The same rules the person chose when following: which sports, timing, minimum size, and whether to see sells.
      const sports = JSON.parse(f.sports) as string[];
      const timings = JSON.parse(f.timing) as string[];
      return trades
        .map((t) => ({ t, cls: classifyWithMeta(t.event_slug, t.title, meta.get(t.event_slug)) }))
        .filter((x) => x.cls)
        .filter(({ t, cls }) => {
          if (t.side === "SELL" && !f.includeSells) return false;
          if (sports.length && !sports.includes(cls!.sport)) return false;
          if (timings.length) {
            const m = meta.get(t.event_slug);
            const lead = m?.startTime ? Math.round((m.startTime.getTime() / 1000 - t.timestamp) / 60) : null;
            if (!timings.includes(timingFor(lead, !!m?.isGame))) return false;
          }
          return true;
        })
        .map(({ t, cls }) => ({
          id: `${t.transaction_hash}:${t.outcome_index}:${t.side}`,
          address: f.bettorId,
          name: pm.displayName(f.bettor.name, f.bettor.pseudonym, f.bettorId),
          profileImage: f.bettor.profileImage,
          side: t.side,
          title: t.title,
          outcome: t.outcome,
          outcomeIndex: t.outcome_index,
          price: t.price,
          usd: t.size * t.price,
          shares: t.size,
          fills: 1,
          sport: cls!.sport,
          league: cls!.league,
          eventSlug: t.event_slug,
          timestamp: t.timestamp,
          minSize: f.minSize,
        }));
    })
    .sort((a, b) => b.timestamp - a.timestamp);
  // One bet per pick: fills of the same selection (same bettor, market, side) close together are merged,
  // and the same trade listed twice is counted once.
  const seen = new Set<string>();
  const merged: (typeof items)[number][] = [];
  const open = new Map<string, (typeof items)[number]>();
  for (const it of items) {
    const fill = `${it.id}:${it.shares}:${it.timestamp}`;
    if (seen.has(fill)) continue;
    seen.add(fill);
    const key = `${it.address}|${it.eventSlug}|${it.title}|${it.outcomeIndex}|${it.side}`;
    const prev = open.get(key);
    if (prev && (prev.timestamp - it.timestamp) * 1000 <= GROUP_MS) {
      prev.usd += it.usd;
      prev.shares += it.shares;
      prev.fills += 1;
      prev.price = prev.shares > 0 ? prev.usd / prev.shares : prev.price; // volume-weighted
      continue;
    }
    const copy = { ...it };
    open.set(key, copy);
    merged.push(copy);
  }
  const shown = merged.filter((it) => !it.minSize || it.usd >= it.minSize).map(({ minSize: _m, ...it }) => it);
  return Response.json({ items: await withBook(shown.slice(0, 60)) });
}
