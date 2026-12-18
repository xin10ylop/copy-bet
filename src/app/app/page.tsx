import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Games } from "./Games";

export const metadata = { title: "Games · CopyBet" };

/** Params the Games screen understands. Anything else is an old Discover link (/app?s=soccer…): send it there. */
const OWN = new Set(["sp", "lg", "intro", "signin", "goal"]);

export default async function GamesPage({ searchParams }: PageProps<"/app">) {
  const sp = await searchParams;
  if (Object.keys(sp).some((k) => !OWN.has(k))) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (!OWN.has(k)) for (const one of Array.isArray(v) ? v : v === undefined ? [] : [v]) q.append(k, one);
    redirect(`/app/discover?${q}`);
  }
  return (
    <Suspense>
      <Games />
    </Suspense>
  );
}
