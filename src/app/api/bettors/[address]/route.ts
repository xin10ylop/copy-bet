import { NextRequest, after } from "next/server";
import { paramsToFilter } from "@/lib/filters";
import { bettorProfile } from "@/lib/server/stats";
import { indexBettor } from "@/lib/server/indexer";
import { db } from "@/lib/server/db";
import { scheduleFreshnessCheck } from "@/lib/server/autorefresh";

export const maxDuration = 60;

/** Re-index a known bettor in the background when their data is older than this. */
const STALE_MS = 30 * 60_000;
/** A bettor nobody has indexed yet is indexed while the request waits, but never longer than this. */
const FIRST_INDEX_WAIT_MS = 25_000;
const refreshing = new Set<string>();

const NOT_A_BETTOR = "This link doesn't contain a valid bettor ID, so there's no record to show. Find a bettor in Discover or Search instead.";
const NO_BETS = "This account hasn't placed any sports bets on Polymarket, so there's no record to show. Find a bettor in Discover or Search instead.";

export async function GET(req: NextRequest, ctx: RouteContext<"/api/bettors/[address]">) {
  const { address: raw } = await ctx.params;
  const address = raw.toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(address)) return Response.json({ error: NOT_A_BETTOR, notFound: true }, { status: 400 });

  const known = await db.bettor.findUnique({ where: { address }, select: { lastIndexedAt: true } });
  if (!known?.lastIndexedAt) {
    // First time anyone opens this bettor: wait for the first index, capped so the page never hangs.
    const r = await Promise.race([indexBettor(address).catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), FIRST_INDEX_WAIT_MS))]);
    if (r && "empty" in r) return Response.json({ error: NO_BETS, notFound: true }, { status: 404 });
  } else if (Date.now() - known.lastIndexedAt.getTime() > STALE_MS && !refreshing.has(address)) {
    // Known bettor: answer from what we have now and refresh in the background (stale-while-revalidate).
    refreshing.add(address);
    after(() => indexBettor(address).catch(() => null).finally(() => refreshing.delete(address)));
  }
  scheduleFreshnessCheck(req.nextUrl.origin);

  const profile = await bettorProfile(address, paramsToFilter(req.nextUrl.searchParams));
  if (!profile) return Response.json({ error: "We're still reading this bettor's history from Polymarket, so their record isn't ready yet. Try again in a minute." }, { status: 503 });
  if (!profile.everything.bets && !profile.positions.length && !profile.recent.length) return Response.json({ error: NO_BETS, notFound: true }, { status: 404 });
  // Same for everyone (follow state comes from /api/me), so the CDN can serve it for a short while.
  return Response.json(profile, { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=300" } });
}
