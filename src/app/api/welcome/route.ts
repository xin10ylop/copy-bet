import { getLandingData } from "@/lib/server/landing";

/** Real numbers for onboarding: a live bet from a top bettor, and how many bettors are winning. */
export async function GET() {
  const d = await getLandingData();
  return Response.json(
    { tracked: d.tracked, winners30d: d.winners30d, star: d.phone.bettors[0] ?? null, alert: d.phone.alert, compare: d.phone.compare },
    { headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=600" } },
  );
}
