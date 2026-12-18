import { getGames } from "@/lib/server/games";
import { fail } from "@/lib/server/http";

export const maxDuration = 60;

export async function GET() {
  try {
    const data = await getGames();
    // Who's on which game moves slowly: let the CDN serve it for a minute and refresh behind the scenes.
    return Response.json(data, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=1200" } });
  } catch (e) {
    console.log("[games] list failed", (e as Error).message);
    return fail(503, "We couldn't load today's games from Polymarket just now. Try again in a minute.");
  }
}
