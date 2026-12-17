import { redirect } from "next/navigation";

/** Portfolio (following bettors) was retired: the app is organised by game now, and Saved holds starred games. */
export default function PortfolioPage() {
  redirect("/app/saved");
}
