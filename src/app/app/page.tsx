import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Games } from "./Games";

export const metadata = { title: "Games · CopyBet" };

/** Params the Games screen understands. Anything else is an old Discover link (/app?s=soccer…): keep the sport. */
const OWN = new Set(["sp", "lg", "intro", "signin", "goal"]);

export default async function GamesPage({ searchParams }: PageProps<"/app">) {
  const sp = await searchParams;
  if (Object.keys(sp).some((k) => !OWN.has(k))) {
    const sport = typeof sp.s === "string" ? sp.s.split(",")[0] : null;
    redirect(sport ? `/app?sp=${encodeURIComponent(sport)}` : "/app");
  }
  return (
    <Suspense>
      <Games />
    </Suspense>
  );
}
