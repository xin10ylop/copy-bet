import { NextRequest } from "next/server";
import { db } from "@/lib/server/db";
import { displayName } from "@/lib/polymarket";

type Hit = { address: string; name: string; profileImage: string | null; tracked: boolean; flagged: boolean };

// Find bettors by name: the ones we already track first, then Polymarket's own profile search.
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 2) return Response.json({ results: [] });

  const [local, remote] = await Promise.all([
    db.bettor
      .findMany({
        where: { OR: [{ name: { contains: q, mode: "insensitive" } }, { pseudonym: { contains: q.replace(/\s+/g, "-"), mode: "insensitive" } }] },
        select: { address: true, name: true, pseudonym: true, profileImage: true, isMarketMaker: true, lbPnlAll: true },
        orderBy: { lbPnlAll: { sort: "desc", nulls: "last" } },
        take: 8,
      })
      .catch(() => []),
    fetch(`https://gamma-api.polymarket.com/public-search?q=${encodeURIComponent(q)}&search_profiles=true&limit_per_type=8`, { signal: AbortSignal.timeout(4000) })
      .then((r) => (r.ok ? r.json() : { profiles: [] }))
      .then((j: { profiles?: { name?: string; pseudonym?: string; profileImage?: string; proxyWallet?: string }[] }) => j.profiles ?? [])
      .catch(() => []),
  ]);

  const seen = new Set<string>();
  const results: Hit[] = [];
  const lower = q.toLowerCase();
  for (const b of local) {
    seen.add(b.address);
    results.push({ address: b.address, name: displayName(b.name, b.pseudonym, b.address), profileImage: b.profileImage, tracked: true, flagged: b.isMarketMaker });
  }
  for (const p of remote) {
    const address = p.proxyWallet?.toLowerCase();
    if (!address || !/^0x[0-9a-f]{40}$/.test(address) || seen.has(address)) continue;
    seen.add(address);
    results.push({ address, name: displayName(p.name, p.pseudonym, address), profileImage: p.profileImage ?? null, tracked: false, flagged: false });
  }
  // Exact name matches first, then tracked bettors (they have a record ready).
  results.sort((a, b) => Number(b.name.toLowerCase() === lower) - Number(a.name.toLowerCase() === lower) || Number(b.tracked) - Number(a.tracked));
  return Response.json({ results: results.slice(0, 10) }, { headers: { "Cache-Control": "public, s-maxage=60" } });
}
