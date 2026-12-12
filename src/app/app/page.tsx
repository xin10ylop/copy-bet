import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Games } from "./Games";

export const metadata = { title: "Games · CopyBet" };

/** Params the Games screen understands; anything else is an old Discover link (/app?s=soccer…). */
const OWN = new Set(["lg", "intro", "signin"]);

export default async function GamesPage({ searchParams }: PageProps<"/app">) {
  const sp = await searchParams;
  const keys = Object.keys(sp);
  if (keys.some((k) => !OWN.has(k))) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) for (const one of Array.isArray(v) ? v : v === undefined ? [] : [v]) q.append(k, one);
    redirect(`/app/discover?${q}`);
  }
  return (
    <Suspense>
      <Games />
    </Suspense>
  );
}
