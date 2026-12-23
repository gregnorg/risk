import { historyText, participant, type HistoryEntry } from "./game-history.ts";
import { beginReplay, pastTurns, recordAction, trimReplay, type TurnReplay } from "./turn-replay.ts";
import { friendlyPath, regions, territories } from "./world.ts";
import { attackLuck, attackSummary } from "./attack-luck.ts";

const hour = 3_600_000;
const WAIT = 48 * hour;
const PLAY = hour;

export type Player = { id: string; name: string; cards: number[]; misses: number; out: boolean; replayFrom?: number };
type Holding = { owner: number | null; armies: number };
type Occupation = { from: number; to: number; minimum: number };
export type Game = {
  practice?: boolean;
  players: Player[];
  board: Holding[];
  turn: number;
  roundTurn: number;
  phase: "waiting" | "deploy" | "attack" | "fortify" | "finished";
  deadline: number;
  troops: number;
  captured: boolean;
  occupation: Occupation | null;
  deck: number[];
  discard: number[];
  trades: number;
  winner: number | null;
  log: HistoryEntry[];
  replay?: TurnReplay;
  lastAttack?: { lost: number; defeated: number; luck: string; logIndex?: number };
  turnRolls?: Record<number, { attacker: number[]; defender: number[] }[]>;
};

export type Move =
  | { type: "start" | "done-deploying" | "done-attacking" | "end" }
  | { type: "deploy"; to: number; count: number }
  | { type: "attack"; from: number; to: number; dice: number; auto: boolean }
  | { type: "occupy"; count: number }
  | { type: "fortify"; from: number; to: number; count: number }
  | { type: "trade"; cards: number[]; bonus: number };

function requireMove(condition: unknown, message: string): asserts condition {
  if (!condition) throw new MoveError(message);
}

export class MoveError extends Error {}

function randomBelow(limit: number) {
  const sample = new Uint32Array(1);
  const ceiling = 2 ** 32 - (2 ** 32 % limit);
  do { crypto.getRandomValues(sample); } while (sample[0] >= ceiling);
  return sample[0] % limit;
}

function shuffle<T>(source: readonly T[]) {
  const copy = [...source];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function newGame(users: { id: string; name: string }[], now: number): Game {
  requireMove(users.length >= 2 && users.length <= 6 && new Set(users.map((user) => user.id)).size === users.length,
    "Choose between two and six distinct players.");
  return deal(shuffle(users), now);
}

export function newPracticeGame(owner: { id: string; name: string }, now: number): Game {
  const seats = ["Gold", "Teal"].map(color => ({ id: owner.id, name: `${owner.name} (${color})` }));
  return { ...deal(seats, now), practice: true };
}

function deal(users: { id: string; name: string }[], now: number): Game {
  const players = users.map((user) => ({ ...user, cards: [], misses: 0, out: false }));
  const order = shuffle(territories.map(({ id }) => id));
  const board = territories.map((): Holding => ({ owner: null, armies: 3 }));
  const dealt = order.length - order.length % players.length;
  order.slice(0, dealt).forEach((id, index) => { board[id].owner = index % players.length; });
  return {
    players, board, turn: 0, roundTurn: 0, phase: "waiting", deadline: now + WAIT,
    troops: 0, captured: false, occupation: null,
    deck: shuffle([...order, order.length, order.length + 1]), discard: [],
    trades: 0, winner: null, log: [{ ...participant(players, 0), action: "goes first." }],
  };
}

export function reinforcement(game: Game, player = game.turn) {
  const count = game.board.filter(({ owner }) => owner === player).length;
  return Math.max(3, Math.floor(count / 3)) + regions.reduce((bonus, { bonus: value }, region) =>
    territories.every((t) => t.region !== region || game.board[t.id].owner === player) ? bonus + value : bonus, 0);
}

const cardOrder = ["Red", "Green", "Blue", "Wild"] as const;

export function cardSymbol(card: number) {
  return card >= territories.length ? "Wild" : cardOrder[card % 3];
}

export function validSet(cards: number[]) {
  const symbols = cards.map(cardSymbol).filter((symbol) => symbol !== "Wild");
  const distinct = new Set(symbols).size;
  return cards.length === 3 && new Set(cards).size === 3 && (distinct <= 1 || distinct === symbols.length);
}

function hasTradeSet(cards: number[]) {
  // Five cards guarantee a set. With four, try leaving each card out.
  if (cards.length >= 5) return true;
  if (cards.length === 4) return cards.some((_, i) => validSet(cards.filter((_, j) => j !== i)));
  return validSet(cards);
}

export function tradeValue(trades: number) {
  return [4, 6, 8, 10, 12, 15][trades] ?? 15 + (trades - 5) * 5;
}

function draw(game: Game) {
  if (!game.deck.length) {
    game.deck = shuffle(game.discard);
    game.discard = [];
  }
  const card = game.deck.pop();
  if (card !== undefined) game.players[game.turn].cards.push(card);
}

function finishTurn(game: Game, now: number) {
  delete game.lastAttack;
  delete game.turnRolls;
  if (game.captured) {
    draw(game);
    recordAction(game, "earned a card.");
  }
  const offset = game.players.findIndex((_, i) => !game.players[(game.turn + i + 1) % game.players.length].out);
  if (offset < 0) {
    game.phase = "finished";
    game.log.push("The game ended after all players were removed.");
    return;
  }
  game.players[game.turn].replayFrom = game.log.length + 1;
  game.turn = (game.turn + offset + 1) % game.players.length;
  trimReplay(game);
  game.roundTurn++;
  game.phase = "waiting";
  game.deadline = now + WAIT;
  game.troops = 0;
  game.captured = false;
  game.log.push({ ...participant(game.players, game.turn), action: "is up." });
}

function occupy(game: Game, count: number) {
  const move = game.occupation;
  requireMove(move && Number.isInteger(count) && count >= move.minimum && count < game.board[move.from].armies,
    "Move at least the winning dice count and leave one army behind.");
  game.board[move.from].armies -= count;
  game.board[move.to].armies = count;
  game.occupation = null;
  recordAction(game, `moved ${count} armies into ${territories[move.to].name}.`, [move.from, move.to]);
  if (game.players[game.turn].cards.length >= 5) game.phase = "deploy";
}

function finishIfLastPlayer(game: Game) {
  if (game.phase === "finished") return false;
  const winner = game.players.findIndex(player => !player.out);
  if (winner < 0 || game.players.some((player, i) => i !== winner && !player.out)) return false;
  if (game.occupation) occupy(game, game.occupation.minimum);
  game.turn = winner;
  game.winner = winner;
  game.phase = "finished";
  game.troops = 0;
  game.captured = false;
  game.log.push({ ...participant(game.players, winner), action: "won the game." });
  return true;
}

// Also resolve captures saved before occupation took priority over trading.
export function advanceCapture(game: Game) {
  if (!game.occupation) return false;
  if (finishIfLastPlayer(game)) return true;
  if (game.phase === "deploy") {
    game.phase = "attack";
    return true;
  }
  return false;
}

function neutralize(game: Game, seat: number) {
  const player = game.players[seat];
  const active: number[] = [];
  for (const [id, holding] of game.board.entries()) {
    if (holding.owner !== seat) continue;
    active.push(id);
    holding.owner = null;
  }
  game.discard.push(...player.cards.splice(0));
  player.out = true;
  return active;
}

export function removeDeletedPlayers(game: Game, deletedIds: string[], now: number) {
  if (game.phase === "finished") return false;
  let changed = false;
  for (const [seat, player] of game.players.entries()) {
    if (player.out || !deletedIds.includes(player.id)) continue;
    beginReplay(game);
    if (seat === game.turn && game.occupation) occupy(game, game.occupation.minimum);
    const active = neutralize(game, seat);
    recordAction(game, "was eliminated because their account was deleted. Their territories are now neutral.", active, { seat });
    changed = true;
  }
  // Resolve the entire batch first so another deleted account cannot be awarded a win.
  if (finishIfLastPlayer(game)) return true;
  if (changed && game.players[game.turn].out) {
    game.captured = false;
    game.troops = 0;
    finishTurn(game, now);
  }
  return changed;
}

export function advanceExpired(game: Game, now: number) {
  if (game.practice) return false;
  // Older saves may already have a sole survivor with a pending deadline.
  if (finishIfLastPlayer(game)) return true;
  if (game.phase === "finished" || game.deadline > now) return false;
  const player = game.players[game.turn];
  if (game.phase === "waiting") {
    beginReplay(game);
    player.misses++;
    const holdings = game.board.flatMap(({ owner }, id) => owner === game.turn ? [id] : []);
    const count = reinforcement(game);
    const deployed = new Set<number>();
    for (let i = 0; i < count; i++) {
      const id = holdings[randomBelow(holdings.length)];
      game.board[id].armies++;
      deployed.add(id);
    }
    recordAction(game, `missed the start deadline. ${count} armies deployed automatically.`, [...deployed]);
    if (player.misses >= 3) {
      const removed = neutralize(game, game.turn);
      recordAction(game, "was removed after three consecutive missed turns.", removed);
      if (finishIfLastPlayer(game)) return true;
    }
  } else {
    recordAction(game, "ran out of time.");
    if (game.occupation) {
      advanceCapture(game);
      if (game.occupation) occupy(game, game.occupation.minimum);
    }
  }
  if (game.winner === null) finishTurn(game, now);
  return true;
}

export function advanceCompletedDeployment(game: Game) {
  const player = game.players[game.turn];
  if (game.phase !== "deploy" || game.troops !== 0 || game.occupation || player.cards.length >= 5) return false;
  game.phase = "attack";
  recordAction(game, "finished deploying.");
  return true;
}

export function play(game: Game, userId: string, move: Move, now: number) {
  const player = game.players[game.turn];
  requireMove(game.phase !== "finished" && (game.practice || game.deadline > now) && player.id === userId, "You cannot act on this turn.");
  requireMove(!game.occupation || move.type === "occupy", "Choose how many armies to move into the captured territory.");
  if (game.phase !== "waiting" && player.cards.length >= 5 && !game.occupation && move.type !== "occupy") {
    requireMove(move.type === "trade", "Trade in a set before continuing.");
  }
  beginReplay(game);
  switch (move.type) {
    case "start":
      requireMove(game.phase === "waiting", "The turn has already started.");
      player.misses = 0;
      game.deadline = now + PLAY;
      game.phase = "deploy";
      game.troops = reinforcement(game);
      recordAction(game, "started their turn.");
      break;
    case "trade": {
      requireMove(game.phase === "deploy", "Trade cards during deployment.");
      requireMove(move.cards.every((card) => player.cards.includes(card)) && validSet(move.cards), "Select a valid set of three cards.");
      const eligible = move.cards.filter((card) => game.board[card]?.owner === game.turn);
      requireMove(eligible.length === 0 ? move.bonus === -1 : eligible.includes(move.bonus), "Choose one matching territory you own.");
      if (eligible.length) game.board[move.bonus].armies += 2;
      player.cards = player.cards.filter((card) => !move.cards.includes(card));
      game.discard.push(...move.cards);
      const value = tradeValue(game.trades++);
      game.troops += value;
      recordAction(game, `traded a set for ${value} armies.`, eligible.length ? [move.bonus] : []);
      break;
    }
    case "deploy":
      requireMove(game.phase === "deploy" && game.board[move.to]?.owner === game.turn &&
        Number.isInteger(move.count) && move.count > 0 && move.count <= game.troops, "Choose a territory you own and a valid army count.");
      game.board[move.to].armies += move.count;
      game.troops -= move.count;
      recordAction(game, `deployed ${move.count} to ${territories[move.to].name}.`, [move.to]);
      break;
    case "done-deploying":
      requireMove(game.phase === "deploy" && !game.troops, "Deploy your available armies first.");
      break;
    case "attack": {
      const source = game.board[move.from];
      const target = game.board[move.to];
      const dice = move.auto ? 3 : move.dice;
      requireMove(game.phase === "attack" && source?.owner === game.turn && target && target.owner !== game.turn &&
        territories[move.from].adjacent.includes(move.to) && Number.isInteger(dice) && dice >= 1 && dice <= 3 && source.armies > dice,
        "Choose adjacent enemy territory and leave one army behind.");
      let lost = 0;
      let defeated = 0;
      const luck = attackLuck();
      const rolls: { attacker: number[]; defender: number[] }[] = [];
      do {
        const attacker = Array.from({ length: dice }, () => 1 + randomBelow(6)).sort((a, b) => b - a);
        const defender = Array.from({ length: Math.min(2, target.armies) }, () => 1 + randomBelow(6)).sort((a, b) => b - a);
        luck.addRoll(attacker.length, defender.length);
        rolls.push({ attacker, defender });
        for (let i = 0; i < Math.min(attacker.length, defender.length); i++) {
          if (attacker[i] > defender[i]) { target.armies--; defeated++; }
          else { source.armies--; lost++; }
        }
      } while (move.auto && source.armies > 3 && target.armies > 0);
      const logIndex = game.log.length;
      game.lastAttack = { lost, defeated, luck: luck.rating(defeated), logIndex };
      (game.turnRolls ??= {})[logIndex] = rolls;
      recordAction(game, `attacked ${territories[move.to].name} from ${territories[move.from].name}. ${attackSummary(game.lastAttack)}`, [move.from, move.to],
        { banner: `attacked · ${territories[move.from].name} −${lost} → ${territories[move.to].name} −${defeated}` });
      if (!target.armies) {
        const former = target.owner;
        target.owner = game.turn;
        game.occupation = { from: move.from, to: move.to, minimum: dice };
        game.captured = true;
        recordAction(game, `captured ${territories[move.to].name}.`, [move.to]);
        if (former !== null && !game.board.some(({ owner }) => owner === former)) {
          const eliminated = game.players[former];
          eliminated.out = true;
          player.cards.push(...eliminated.cards.splice(0));
          recordAction(game, "eliminated", [move.to], { target: former });
        }
      }
      break;
    }
    case "occupy":
      occupy(game, move.count);
      break;
    case "done-attacking":
      requireMove(game.phase === "attack", "You are not in the attack phase.");
      game.phase = "fortify";
      delete game.lastAttack;
      recordAction(game, "finished attacking.");
      break;
    case "fortify":
      requireMove(game.phase === "fortify" && friendlyPath(game, move.from, move.to) && Number.isInteger(move.count) &&
        move.count >= 1 && move.count < game.board[move.from].armies, "Choose connected friendly territories and leave one army behind.");
      game.board[move.from].armies -= move.count;
      game.board[move.to].armies += move.count;
      recordAction(game, `moved ${move.count} armies to ${territories[move.to].name}.`, [move.from, move.to]);
      finishTurn(game, now);
      break;
    case "end":
      requireMove(game.phase === "fortify", "Finish attacking before ending your turn.");
      recordAction(game, "ended their turn.");
      finishTurn(game, now);
      break;
  }
  advanceCapture(game);
  advanceCompletedDeployment(game);
}

export function gameView(game: Game, userId: string | undefined) {
  const seat = game.practice && game.players[game.turn].id === userId
    ? game.turn : game.players.findIndex(player => player.id === userId);
  const hand = game.players[seat]?.cards ?? [];
  return {
    board: game.board, turn: game.turn, phase: game.phase, deadline: game.deadline, practice: game.practice,
    replay: game.phase === "waiting" && seat >= 0 && !game.players[seat].out ? pastTurns(game, seat) : undefined,
    lastAttack: game.lastAttack, turnRolls: game.turnRolls,
    troops: game.troops, occupation: game.occupation, winner: game.winner, log: game.log.map(entry => historyText(game.players, entry)),
    roundTurn: game.roundTurn, trade: tradeValue(game.trades),
    seat, hasTradeSet: hasTradeSet(hand),
    players: game.players.map(({ name, cards, misses, out }, index) => ({
      name, count: cards.length, misses, out,
      nextArmies: out || game.phase === "finished" ? 0 : reinforcement(game, index),
    })),
    hand: hand.map((id) => ({
      id, name: territories[id]?.name ?? "Wild card", symbol: cardSymbol(id),
    })).sort((a, b) => cardOrder.indexOf(a.symbol) - cardOrder.indexOf(b.symbol)),
  };
}
export type GameView = ReturnType<typeof gameView>;
