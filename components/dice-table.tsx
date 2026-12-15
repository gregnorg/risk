import { useState } from "react";
import type { GameView } from "@/lib/conquest";
import { playerColors } from "./world-map";

const modes = ["All", "Attack", "Defense"] as const;

export function DiceTable({ game }: { game: GameView }) {
  const [mode, setMode] = useState<typeof modes[number]>("All");
  const stats = game.diceStats;
  if (!stats) return <p>{game.phase === "finished"
    ? "This game ended before dice tracking began."
    : "Tracking starts with the next roll. Earlier rolls are unavailable."}</p>;

  return <div className="dice-stats">
    <div className="map-action-row" role="group" aria-label="Rolls to show">
      {modes.map(value => <button key={value} className="secondary" aria-pressed={mode === value}
        onClick={() => setMode(value)}>{value}</button>)}
    </div>
    <div className="dice-scroll" tabIndex={0} role="region" aria-label="Player dice results">
      <table>
        <thead><tr>
          <th scope="col">Player</th><th scope="col">Dice</th><th scope="col">Avg.</th>
          <th scope="col">Wins</th><th scope="col">vs. odds</th>
          {[1, 2, 3, 4, 5, 6].map(face => <th key={face} scope="col">{face}</th>)}
        </tr></thead>
        <tbody>{stats.players.map(({ attack, defense }, seat) => {
          const player = game.players[seat];
          const groups = mode === "All" ? [attack, defense] : [mode === "Attack" ? attack : defense];
          const faces = attack.faces.map((_, i) => groups.reduce((sum, row) => sum + row.faces[i], 0));
          const count = faces.reduce((sum, n) => sum + n, 0);
          const total = faces.reduce((sum, n, i) => sum + n * (i + 1), 0);
          const wins = groups.reduce((sum, row) => sum + row.wins, 0);
          const comparisons = groups.reduce((sum, row) => sum + row.comparisons, 0);
          const delta = Math.round((wins - groups.reduce((sum, row) => sum + row.expected, 0)) * 10) / 10;
          return <tr key={seat}>
            <th scope="row"><span className="swatch" style={{ background: playerColors[seat] }} />{" "}
              {player.out ? <s>{player.name}</s> : player.name}{seat === game.seat && " (you)"}</th>
            <td>{count}</td><td>{count ? (total / count).toFixed(2) : "—"}</td>
            <td>{comparisons ? `${wins}/${comparisons}` : "—"}</td>
            <td className={delta < 0 ? "below-odds" : delta > 0 ? "above-odds" : undefined}>
              {comparisons ? `${delta > 0 ? "+" : ""}${delta.toFixed(1)}` : "—"}
            </td>
            {faces.map((n, i) => <td key={i}>{n}</td>)}
          </tr>;
        })}</tbody>
      </table>
    </div>
    <small>Fair dice average 3.5. Wins count paired comparisons. “vs. odds” shows wins above or below expected, including ties won by defenders.</small>
    {stats.partial && <small>Only rolls since tracking began are included.</small>}
  </div>;
}
