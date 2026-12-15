import { revalidatePath } from "next/cache";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { hideFinishedGame, listGames } from "@/lib/conquest-store";
import { GameList } from "@/components/game-list";

async function removeGame(id: string) {
  "use server";
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  await hideFinishedGame(id, session.user.id);
  revalidatePath("/games");
}

export default async function MyGames() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const games = await listGames(session.user.id);
  const turns = games.filter(game => game.myTurn).map(game => game.number);
  return <section className="page-section" data-turn-games={turns.join(",")}>
    <div className="section-heading"><h1>My games</h1><Link className="button" href="/games/new">Start a game</Link></div>
    <GameList removeGame={removeGame} games={games} />
  </section>;
}
