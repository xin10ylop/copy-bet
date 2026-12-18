import { NextRequest, after } from "next/server";
import { paramsToFilter } from "@/lib/filters";
import { listBettors } from "@/lib/server/stats";
import { scheduleFreshnessCheck } from "@/lib/server/autorefresh";

const FRESH_MS = 5 * 60_000;
const STALE_MS = 60 * 60_000;
const memo = new Map<string, { at: number; data: Awaited<ReturnType<typeof listBettors>> }>();
const inflight = new Map<string, ReturnType<typeof listBettors>>();

function compute(key: string, ...args: Parameters<typeof listBettors>) {
  let p = inflight.get(key);
  if (!p) {
    p = listBettors(...args)
      .then((data) => {
        memo.delete(key);
        memo.set(key, { at: Date.now(), data });
        if (memo.size > 500) memo.delete(memo.keys().next().value!);
        return data;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return p;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const filter = paramsToFilter(sp);
  const offset = Math.max(0, Number(sp.get("offset") ?? 0) || 0);
  const limit = Math.min(50, Math.max(1, Number(sp.get("limit") ?? 20) || 20));
  // ?a=0x… returns just that bettor's row for the filter (empty when they don't qualify).
  const only = sp.get("a");
  scheduleFreshnessCheck(req.nextUrl.origin);
  const one = only && /^0x[0-9a-fA-F]{40}$/.test(only) ? only : undefined;
  const key = `${JSON.stringify(filter)}|${limit}|${offset}|${one ?? ""}`;
  const hit = memo.get(key);
  const age = hit ? Date.now() - hit.at : Infinity;
  let data: Awaited<ReturnType<typeof listBettors>>;
  if (hit && age < FRESH_MS) data = hit.data;
  else if (hit && age < STALE_MS) {
    // Rankings only move when bettors are re-indexed: show the last copy now, recompute behind it.
    data = hit.data;
    after(() => compute(key, filter, limit, offset, one).catch(() => {}));
  } else data = await compute(key, filter, limit, offset, one);
  return Response.json(data, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" } });
}
