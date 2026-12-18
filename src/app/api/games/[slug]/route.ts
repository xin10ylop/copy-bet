import { NextRequest } from "next/server";
import { getGame } from "@/lib/server/games";
import { fail } from "@/lib/server/http";

export const maxDuration = 60;

const NOT_A_GAME = "This link doesn't point to a game we cover, so there's nothing to show. Pick a game from the Games tab instead.";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/games/[slug]">) {
  const { slug } = await ctx.params;
  try {
    const game = await getGame(slug.toLowerCase());
    if (!game) return Response.json({ error: NOT_A_GAME, notFound: true }, { status: 404 });
    return Response.json(game, { headers: { "Cache-Control": "public, s-maxage=45, stale-while-revalidate=1800" } });
  } catch (e) {
    console.log("[games] detail failed", slug, (e as Error).message);
    return fail(503, "We couldn't load this game from Polymarket just now. Try again in a minute.");
  }
}
