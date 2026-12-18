import { Suspense } from "react";
import { Discover } from "./Discover";

export const metadata = { title: "Discover · CopyBet" };

export default function DiscoverPage() {
  return (
    <Suspense>
      <Discover />
    </Suspense>
  );
}
