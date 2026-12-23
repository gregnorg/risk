import Link from "next/link";
import { Fragment } from "react";
import type { listGames } from "@/lib/conquest-store";

type GameListProps = {
  games: Awaited<ReturnType<typeof listGames>>;
  removeGame?: (id: string) => Promise<void>;
};

export function GameList({ games, removeGame }: GameListProps) {
  if (!games.length) return <p className="empty">No games yet.</p>;
  return <ul className="game-list">{games.map((game) => (
    <li key={game.id}>
      <Link href={`/games/${game.id}`}>
        <div>
          <strong>Game #{game.number}{game.practice && " · Private practice"}</strong>
          <span>{game.players.map(({ name, out }, seat) => (
            <Fragment key={seat}>
              {seat > 0 && " · "}
              {out ? <s title="Eliminated">{name}</s> : name}
            </Fragment>
          ))}</span>
        </div>
        <span>
          {game.myTurn && <span className="swatch turn-dot" role="img" aria-label="Your turn" />}
          {game.phase === "finished" ? game.winner ? `${game.winner} won` : "Game ended" : `${game.current}’s turn`}
        </span>
      </Link>
      {removeGame && game.phase === "finished" && <form action={removeGame.bind(null, game.id)}>
        <button className="secondary" aria-label={`Remove Game #${game.number} from My games`}>Remove from My games</button>
      </form>}
    </li>
  ))}</ul>;
}
