import { redirect } from "next/navigation";

/** Discover was folded into Games. Old links keep their sport. */
export default async function DiscoverPage({ searchParams }: PageProps<"/app/discover">) {
  const sp = await searchParams;
  const sport = typeof sp.s === "string" ? sp.s.split(",")[0] : null;
  redirect(sport ? `/app?sp=${encodeURIComponent(sport)}` : "/app");
}
