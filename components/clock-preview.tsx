import { formatClock } from "@/lib/format-clock";

export function ClockPreview({ mine, opponent, myColor }: {
  mine: string | null;
  opponent: string | null;
  myColor?: "White" | "Black";
}) {
  if (mine === null || opponent === null) return null;

  const opponentColor = myColor === "White" ? "Black" : "White";
  return <span className="clock-preview">
    <span>Your clock{myColor && ` (${myColor})`} <strong>{formatClock(Number(mine))}</strong></span>
    <span>Opponent{myColor && ` (${opponentColor})`} <strong>{formatClock(Number(opponent))}</strong></span>
  </span>;
}
