import Link from "next/link";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { WorldMap } from "@/components/world-map";
import { InstallAppButton } from "@/components/home-screen";

export default async function Home() {
  const session = await auth.api.getSession({ headers: await headers() });
  return (
    <div className="home">
      <section className="hero">
        <div className="hero-copy">
          <h1>WarTable</h1>
          <p>Command your armies across 42 territories in a turn-based game for 2–6 players.</p>
          <div className="actions">
            <Link className="button" href={session ? "/games/new" : "/signup"}>{session ? "Start a game" : "Create account"}</Link>
            <Link className="button secondary" href="/games/all">Watch a game</Link>
            <InstallAppButton />
          </div>
        </div>
        <div className="hero-map" aria-hidden="true"><WorldMap /></div>
      </section>
    </div>
  );
}
