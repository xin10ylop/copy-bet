import { after } from "next/server";
import { db } from "./db";
import { TOP_N } from "./indexer";

/**
 * Keeps the data fresh even when scheduled crons don't fire: whenever the app is used and too many tracked
 * bettors are stale, start one background refresh (the cron route) — at most once per MIN_GAP_MS across all
 * server instances, using a lock row in the database.
 */
const LOCK_ID = "refresh-lock";
/** A bettor counts as stale after this long without a refresh. Matches the cron route's REFRESH_MS. */
export const STALE_MS = 4 * 3600_000;
/** Start a refresh when at least this share of bettors is stale. */
const STALE_SHARE = 0.1;
/** Never start refreshes closer together than this. */
const MIN_GAP_MS = 30 * 60_000;
/** While the table is still filling (under half of TOP_N), start the next run sooner. */
const FILLING_GAP_MS = 10 * 60_000;
/** Per-instance throttle on the freshness check itself. */
const CHECK_EVERY_MS = 5 * 60_000;
let lastCheck = 0;

export function scheduleFreshnessCheck(origin: string) {
  const secret = process.env.CRON_SECRET;
  if (!secret || Date.now() - lastCheck < CHECK_EVERY_MS) return;
  lastCheck = Date.now();
  after(async () => {
    try {
      const [total, stale] = await Promise.all([
        db.bettor.count(),
        db.bettor.count({ where: { OR: [{ lastIndexedAt: null }, { lastIndexedAt: { lt: new Date(Date.now() - STALE_MS) } }] } }),
      ]);
      // A half-empty table (a new database, or a refresh that died part-way) also needs a run.
      const filling = total < TOP_N / 2;
      if (!filling && stale / total < STALE_SHARE) return;
      const gap = filling ? FILLING_GAP_MS : MIN_GAP_MS;
      await db.auditCheck.upsert({ where: { id: LOCK_ID }, create: { id: LOCK_ID, kind: "lock", subject: "refresh", ok: true, issues: [], at: new Date(0) }, update: {} });
      const claimed = await db.auditCheck.updateMany({ where: { id: LOCK_ID, at: { lt: new Date(Date.now() - gap) } }, data: { at: new Date() } });
      if (claimed.count !== 1) return; // another instance started one recently
      console.log(`[autorefresh] ${stale}/${total} bettors stale: starting a refresh`);
      await fetch(`${origin}/api/cron/index`, { headers: { authorization: `Bearer ${secret}` }, cache: "no-store", signal: AbortSignal.timeout(25_000) });
    } catch (e) {
      console.log("[autorefresh] failed", (e as Error).message);
    }
  });
}
