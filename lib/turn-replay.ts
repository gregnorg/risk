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
  const name = game.players[seat].name;
  let nextHandoff = game.log.length;
  for (let i = game.log.length - 1; i >= 0; i--) {
    const line = game.log[i];
    if (nextHandoff < game.log.length && (line === `${name} is up.` || line === `${name} goes first.`)) {
      return nextHandoff + 1;
    }
    if (line.endsWith(" is up.")) nextHandoff = i;
  }
  return 1;
}

export function pastTurns(game: Game, seat: number): TurnReplay {
  const start = game.players[seat].replayFrom ?? legacyStart(game, seat);
  let board = game.replay?.board ?? game.board;
  const steps: ReplayStep[] = [];
  // Other players may have taken their turns more recently than the next seat.
  for (const step of game.replay?.steps ?? []) {
    if (step.index < start) board = applyStep(board, step);
    else steps.push(step);
  }
  const first = game.replay?.steps[0]?.index ?? game.log.length;
  const legacy: ReplayStep[] = [];
  for (let index = start; index < first; index++) {
    const line = game.log[index];
    if (line.endsWith(" is up.")) continue;
    const active = territories.filter(tile => line.includes(tile.name)).map(tile => tile.id);
    legacy.push({ index, active, changes: [], legacy: true });
  }
  return { board, steps: [...legacy, ...steps] };
}

export function recordAction(game: Game, text: string, active: number[] = [], label?: string) {
  const replay = game.replay ??= { board: game.board.map(tile => ({ ...tile })), steps: [] };
  const changes = active.map(id => ({ ...game.board[id] }));
  replay.steps.push({ index: game.log.length, active, changes, label });
  game.log.push(text);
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
