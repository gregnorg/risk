import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { notFound, redirect } from "next/navigation";
import { loadGameHistory } from "@/lib/game-history-repository";
import GameHistory from "@/components/game-history";

export const dynamic = "force-dynamic";

export default async function HistoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const history = await loadGameHistory(id, { allowTournament: true });
  if (!history) notFound();
  const { game, frames } = history;
  return <section className="game-page">
    <h1>Game History</h1>
    {game.game_type === "territory" ? <p>Blue · {game.white_name} / Orange · {game.black_name}</p>
      : <p><span className="player-white">{game.white_name}</span> vs <span className="player-black">{game.black_name}</span></p>}
    <GameHistory frames={frames} gameId={game.id} whiteId={game.x_player_id} blackId={game.o_player_id} />
  </section>;
}
