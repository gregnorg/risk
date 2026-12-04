import { listGames } from "@/lib/conquest-store";
import { GameList } from "@/components/game-list";

export const dynamic = "force-dynamic";

export default async function PublicGames() {
  return <section className="page-section">
    <h1>Public games</h1>
    <GameList games={await listGames()} />
  </section>;
}
