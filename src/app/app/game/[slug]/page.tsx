import { GameView } from "./GameView";

export const metadata = { title: "Game · CopyBet" };

export default async function GamePage({ params }: PageProps<"/app/game/[slug]">) {
  const { slug } = await params;
  return <GameView slug={slug.toLowerCase()} />;
}
