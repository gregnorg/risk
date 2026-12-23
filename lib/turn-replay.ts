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

// Older saves have only prose.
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

// Old turns have no snapshots. Walk backward from the earliest saved board,
// keeping the post-action holdings for forward playback. Stop at an ambiguous
// change instead of applying guessed counts to the rest of the turn.
function restoreLegacy(game: Game, end: Board, steps: ReplayStep[]) {
  const board = end.map(tile => ({ ...tile }));
  const country = (name: string) => territories.find(t => t.name === name)?.id;
  const text = (index: number) => historyText(game.players, game.log[index]);
  const attack = / attacked (.+?) from ([^.(]+?)(?: \([^)]+\))?\. (?:Losses: (\d+) attacking, (\d+) defending\.|Attacker lost (\d+) · Defender lost (\d+)\b)/;

  // Before any elimination, the turn order identifies earlier owners even
  // after a rename. With two players and no neutrals it must be the opponent.
  function previousOwner(id: number, index: number) {
    if (game.players.some(p => p.out)) return;
    if (game.players.length === 2 && !board.some(tile => tile.owner === null)) {
      return board[id].owner === 0 ? 1 : 0;
    }
    let seat = 0;
    let owner: number | undefined;
    const name = territories[id].name;
    for (let i = 1; i < index; i++) {
      const line = text(i);
      if (line.endsWith(" is up.")) seat = (seat + 1) % game.players.length;
      if (line.endsWith(` captured ${name}.`) || line.endsWith(` to ${name}.`) ||
          line.match(attack)?.[2] === name) owner = seat;
    }
    return owner;
  }

  let partial = false;
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    const line = text(step.index);
    const deploy = line.match(/ deployed (\d+) to (.+)\.$/);
    const battle = line.match(attack);
    const capture = line.match(/ captured (.+)\.$/);
    const move = line.match(/ moved (\d+) armies (into|to) (.+)\.$/);
    const remember = (...ids: number[]) => {
      step.active = ids;
      step.changes = ids.map(id => ({ ...board[id] }));
    };
    if (deploy) {
      const to = country(deploy[2]);
      if (to === undefined || board[to].armies <= +deploy[1]) break;
      remember(to);
      board[to].armies -= +deploy[1];
    } else if (battle) {
      const from = country(battle[2]), to = country(battle[1]);
      if (from === undefined || to === undefined || from === to) break;
      remember(from, to);
      board[from].armies += Number(battle[3] ?? battle[5]);
      board[to].armies += Number(battle[4] ?? battle[6]);
    } else if (capture) {
      const to = country(capture[1]);
      if (to === undefined || board[to].armies !== 0) break;
      remember(to);
      const owner = previousOwner(to, step.index);
      if (owner === undefined) partial = true;
      else board[to].owner = owner;
    } else if (move) {
      const to = country(move[3]);
      const count = +move[1];
      if (to === undefined || count <= 0) break;
      let from: number | undefined;
      if (move[2] === "into") {
        // Occupation follows a capture, sometimes with an elimination between.
        let j = i - 1;
        if (j >= 0 && text(steps[j].index).includes(" eliminated ")) j--;
        if (j < 1 || !text(steps[j].index).endsWith(` captured ${move[3]}.`)) break;
        const source = text(steps[j - 1].index).match(attack);
        if (!source || source[1] !== move[3] || board[to].armies !== count) break;
        from = country(source[2]);
      } else {
        // Old fortifications omitted the source. It is provable only when
        // the last occupation is short by exactly the transferred amount.
        if (i < 2 || !text(steps[i - 1].index).endsWith(" finished attacking.")) break;
        const last = text(steps[i - 2].index).match(/ moved (\d+) armies into (.+)\.$/);
        if (!last || board[to].armies <= count) break;
        from = country(last[2]);
        if (from === undefined || board[from].armies + count !== +last[1]) break;
      }
      if (from === undefined || from === to || board[from].owner !== board[to].owner) break;
      remember(from, to);
      board[from].armies += count;
      board[to].armies -= count;
    } else if (!/ (?:started their turn|finished deploying|finished attacking|ended their turn|earned a card|ran out of time|eliminated .+)\.$/.test(line)) {
      break;
    }
    step.legacy = partial;
  }
  return board;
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
  if (legacy.length) board = restoreLegacy(game, board, legacy);
  return { board, steps: [...legacy, ...steps] };
}

export function beginReplay(game: Game) {
  return game.replay ??= { board: game.board.map(tile => ({ ...tile })), steps: [] };
}

export function recordAction(game: Game, action: string, active: number[] = [],
  { seat = game.turn, target, banner }: { seat?: number; target?: number; banner?: string } = {}) {
  const replay = beginReplay(game);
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
