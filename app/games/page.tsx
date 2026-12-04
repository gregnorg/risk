import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { listGames } from "@/lib/conquest-store";
import { GameList } from "@/components/game-list";

export default async function MyGames() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <section className="page-section">
    <div className="section-heading"><h1>My games</h1><Link className="button" href="/games/new">Start a game</Link></div>
    <GameList games={await listGames(session.user.id)} />
  </section>;
}
