import { redirect } from "next/navigation";

/** Portfolio (following bettors) was retired: the app is organised by game now. */
export default function PortfolioPage() {
  redirect("/app");
}
