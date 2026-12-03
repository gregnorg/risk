import { TerritoryMap } from "@/components/territory-board";
import { initialTerritories } from "@/lib/territory";
import Link from "next/link";
import { PwaControls } from "@/components/pwa-controls";
import { getLeaderboards } from "@/lib/leaderboard";

export const dynamic = "force-dynamic";

export default async function Home() {
  const boards = await getLeaderboards();
  const percentageLeader = boards.byPercentage[0];
  const winsLeader = boards.byWins[0];
  const streakLeader = boards.byStreak[0];

  return (
    <section className="center hero territory-home">
      <h1>Borderlands</h1>
      <p>Command your frontier and capture the enemy stronghold.</p>
      <Link className="button" href="/games/new">Challenge a player</Link>
      <TerritoryMap board={initialTerritories()} />
      <section className="home-leaders" aria-label="Leaders">
        <div className="home-leader-grid">
          <article><span>Win percentage</span><strong>{percentageLeader?.username ?? "—"}</strong><small>{percentageLeader ? `${(percentageLeader.winPercentage * 100).toFixed(1)}%` : "No games yet"}</small></article>
          <article><span>Most wins</span><strong>{winsLeader?.username ?? "—"}</strong><small>{winsLeader ? `${winsLeader.wins} ${winsLeader.wins === 1 ? "win" : "wins"}` : "No games yet"}</small></article>
          <article><span>Winning streak</span><strong>{streakLeader?.username ?? "—"}</strong><small>{streakLeader ? `${streakLeader.currentStreak} ${streakLeader.currentStreak === 1 ? "game" : "games"}` : "No games yet"}</small></article>
          <article className="home-champion"><span>Champion</span><strong>{boards.champion?.username ?? "Uncrowned"}</strong><small>Beat them to take the crown</small></article>
        </div>
        <Link className="home-leaders-link" href="/leaderboard">View leaderboards →</Link>
      </section>
      <PwaControls />
    </section>
  );
}
