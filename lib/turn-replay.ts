import { historyText, participant } from "./game-history.ts";
import type { Game } from "./conquest.ts";
import { territories } from "./world.ts";

type Board = Game["board"];
type ReplayStep = {
  index: number;
  active: number[];
  changes: Board;
  legacy?: boolean;
  label?: string;
};

export type TurnReplay = { board: Board; steps: ReplayStep[] };

// Older saves have only prose. Never infer past army counts from that text.
function legacyStart(game: Game, seat: number) {
  // Names can change. Count surviving seats between the viewer and the
  // current turn, keeping any intervening turns by players since eliminated.
  const { players } = game;
  let remaining = 0;
  for (let offset = 1; offset < players.length; offset++) {
    const i = (seat + offset) % players.length;
    if (i === game.turn) break;
    if (!players[i].out) remaining++;
  }
  let nextHandoff: number | undefined;
  for (let i = game.log.length - 1; i >= 0; i--) {
    const entry = game.log[i];
    const handoff = typeof entry === "string" ? entry.endsWith(" is up.") : entry.action === "is up.";
    if (!handoff && i !== 0) continue;
    if (nextHandoff !== undefined) {
      const removed = typeof entry === "string"
        ? players.some(p => p.out && (entry === `${p.name} is up.` || entry === `${p.name} goes first.`))
        : players[entry.seat].out;
      if (!removed) {
        if (!remaining) return nextHandoff + 1;
        remaining--;
      }
    }
    nextHandoff = i;
  }
  return 1;
}

function legacyCountries(line: string) {
  const move = line.match(/ (?:deployed [0-9]+ to|moved [0-9]+ armies (?:to|into)|captured|attacked) ([^.(]+)/);
  if (!move) return [];
  const names = move[1].trim().split(" from ");
  return territories.filter(tile => names.includes(tile.name)).map(tile => tile.id);
}

export function pastTurns(game: Game, seat: number): TurnReplay {
  const start = game.players[seat].replayFrom ?? legacyStart(game, seat);
  let board = game.replay?.board ?? game.board;
  const steps: ReplayStep[] = [];
  // Other players may have taken their turns more recently than the next seat.
  for (const step of game.replay?.steps ?? []) {
    if (step.index < start) board = applyStep(board, step);
    else {
      const entry = game.log[step.index];
      steps.push(typeof entry !== "string" && entry.banner
        ? { ...step, label: historyText(game.players, entry, true) } : step);
    }
  }
  const first = game.replay?.steps[0]?.index ?? game.log.length;
  const legacy: ReplayStep[] = [];
  for (let index = start; index < first; index++) {
    const line = historyText(game.players, game.log[index]);
    if (line.endsWith(" is up.")) continue;
    const active = legacyCountries(line);
    legacy.push({ index, active, changes: [], legacy: true });
  }
  return { board, steps: [...legacy, ...steps] };
}

export function recordAction(game: Game, action: string, active: number[] = [],
  { seat = game.turn, target, banner }: { seat?: number; target?: number; banner?: string } = {}) {
  const replay = game.replay ??= { board: game.board.map(tile => ({ ...tile })), steps: [] };
  const changes = active.map(id => ({ ...game.board[id] }));
  replay.steps.push({ index: game.log.length, active, changes });
  game.log.push({
    ...participant(game.players, seat), action, banner,
    target: target === undefined ? undefined : participant(game.players, target),
  });
}

export function applyStep(board: Board, step: ReplayStep) {
  const next = board.slice();
  step.changes.forEach((tile, i) => { next[step.active[i]] = tile; });
  return next;
}

// Once a seat comes back around, no remaining player needs its previous moves.
export function trimReplay(game: Game) {
  const replay = game.replay;
  const start = game.players[game.turn].replayFrom;
  if (!replay || start === undefined) return;
  let count = 0;
  for (const step of replay.steps) {
    if (step.index >= start) break;
    replay.board = applyStep(replay.board, step);
    count++;
  }
  replay.steps.splice(0, count);
}
