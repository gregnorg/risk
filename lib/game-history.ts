import type { Game, Player } from "./conquest.ts";

// Practice seats share an account. Keep the seat to distinguish their colors.
type Participant = { userId: string; seat: number };
export type HistoryEvent = Participant & {
  action: string;
  target?: Participant;
  banner?: string;
};

// Existing games can contain plain text from before IDs were recorded.
export type HistoryEntry = string | HistoryEvent;

export function participant(players: Player[], seat: number): Participant {
  return { userId: players[seat].id, seat };
}

export function historyText(players: Player[], entry: HistoryEntry, banner = false) {
  if (typeof entry === "string") return entry;
  function name({ userId, seat }: Participant) {
    const player = players[seat];
    if (player?.id === userId) return player.name;
    return players.find(p => p.id === userId)?.name ?? "Former player";
  }
  const action = banner && entry.banner ? entry.banner : entry.action;
  return `${name(entry)} ${action}${entry.target ? ` ${name(entry.target)}.` : ""}`;
}
