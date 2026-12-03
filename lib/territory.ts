export const TERRITORIES = [
  { name: "Northwatch", x: 16, y: 22, owner: "X", units: 3 },
  { name: "Salt Harbor", x: 16, y: 76, owner: "X", units: 3 },
  { name: "Pine Pass", x: 39, y: 19, owner: "X", units: 3 },
  { name: "Low Fen", x: 39, y: 79, owner: "X", units: 3 },
  { name: "Iron Ridge", x: 61, y: 19, owner: "O", units: 3 },
  { name: "Glass Bay", x: 61, y: 79, owner: "O", units: 3 },
  { name: "Ember Fort", x: 84, y: 22, owner: "O", units: 3 },
  { name: "Southpoint", x: 84, y: 76, owner: "O", units: 3 },
] as const;

export const ROUTES = [
  [0, 1], [0, 2], [1, 3], [2, 3], [2, 4], [3, 5], [4, 5], [4, 6], [5, 7], [6, 7],
] as const;

export type TerritorySide = "X" | "O";
export type TerritoryBoard = { owner: TerritorySide; units: number }[];
export type TerritoryOrder = { kind: "reinforce"; to: number } | { kind: "attack"; from: number; to: number; units: number };
export type TerritoryMove = { type: "territory"; order: TerritoryOrder; rolls?: [number, number] };

export const sideName = { X: "Blue", O: "Orange" };
export const initialTerritories = (): TerritoryBoard => TERRITORIES.map(({ owner, units }) => ({ owner, units }));

export function connected(from: number, to: number) {
  return ROUTES.some(([a, b]) => (a === from && b === to) || (a === to && b === from));
}

export function territoryWinner(board: TerritoryBoard): TerritorySide | null {
  if (board[6].owner === "X") return "X";
  if (board[0].owner === "O") return "O";
  return null;
}

export function applyTerritoryMove(board: TerritoryBoard, side: TerritorySide, move: TerritoryMove): TerritoryBoard {
  if (move?.type !== "territory" || territoryWinner(board)) throw new Error("Invalid order.");
  const { order, rolls } = move;
  const next = board.map((territory) => ({ ...territory }));
  const target = Number.isInteger(order?.to) ? next[order.to] : undefined;
  if (!target) throw new Error("Choose a territory on the map.");
  if (order.kind === "reinforce") {
    if (target.owner !== side || target.units >= 5 || rolls !== undefined) throw new Error("Choose a friendly territory with fewer than five units.");
    target.units = Math.min(5, target.units + 2);
    return next;
  }

  if (order.kind !== "attack") throw new Error("Invalid order.");
  const source = Number.isInteger(order.from) ? next[order.from] : undefined;
  if (!source || source.owner !== side || target.owner === side || !connected(order.from, order.to)) {
    throw new Error("Choose a friendly territory and an adjacent enemy territory.");
  }
  if (!Number.isInteger(order.units) || order.units < 1 || order.units > 3 || order.units >= source.units) {
    throw new Error("Send one to three units and leave at least one behind.");
  }
  if (!Array.isArray(rolls) || rolls.length !== 2 || rolls.some((roll) => !Number.isInteger(roll) || roll < 1 || roll > 6)) {
    throw new Error("Invalid battle roll.");
  }
  const [attack, defense] = rolls;
  if (attack + order.units > defense + Math.min(3, target.units)) {
    target.units = Math.max(0, target.units - order.units);
    if (target.units === 0) {
      source.units -= order.units;
      target.owner = side;
      target.units = order.units;
    }
  } else {
    source.units -= 1;
  }
  return next;
}

export function territoryFrames(moves: { payload: unknown; mark: TerritorySide | null; move_number: number }[]) {
  let board = initialTerritories();
  const frames = [{ board, label: "Starting map" }];
  for (const [index, move] of moves.entries()) {
    const side = index % 2 === 0 ? "X" : "O";
    if (move.move_number !== index + 1 || move.mark !== side) throw new Error("Invalid territory history.");
    const payload = move.payload as TerritoryMove;
    const next = applyTerritoryMove(board, side, payload);
    const { order, rolls } = payload;
    const target = TERRITORIES[order.to].name;
    let label = `${sideName[side]} reinforced ${target}.`;
    if (order.kind === "attack" && rolls) {
      const attack = rolls[0] + order.units;
      const defense = rolls[1] + Math.min(3, board[order.to].units);
      const outcome = next[order.to].owner === side ? "captured the territory" : attack > defense ? `removed ${board[order.to].units - next[order.to].units} defenders` : "lost one attacker";
      label = `${sideName[side]} attacked ${target} from ${TERRITORIES[order.from].name} (${attack}–${defense}) and ${outcome}.`;
    }
    board = next;
    frames.push({ board, label });
  }
  return frames;
}
