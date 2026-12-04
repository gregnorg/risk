import Link from "next/link";
import type { listGames } from "@/lib/conquest-store";

export function GameList({ games }: { games: Awaited<ReturnType<typeof listGames>> }) {
  if (!games.length) return <p className="empty">No games yet.</p>;
  return <ul className="game-list">{games.map((game) => (
    <li key={game.id}>
      <Link href={`/games/${game.id}`}>
        <strong>{game.names.join(" · ")}</strong>
        <span>{game.phase === "finished" ? game.winner ? `${game.winner} won` : "Game ended" : `${game.current}’s turn`}</span>
      </Link>
    </li>
  ))}</ul>;
}
