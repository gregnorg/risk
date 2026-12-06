const northernAmericaCoast = "224,247 178,226 152,183 108,147 74,132 66,107 48,70 130,35 244,36 277,65 290,94 277,119 261,128 223,160 202,189 208,219 236,233";
const southernAmericaCoast = "236,233 262,227 306,242 352,274 326,329 291,377 278,426 255,408 248,356 226,321 214,277 224,247";
const europeCoast = "559,160 531,173 479,156 459,158 455,139 478,121 483,93 472,83 486,70 503,42 539,37 568,50";
const asiaCoast = "568,50 640,37 758,47 822,31 931,67 949,99 911,121 880,155 857,203 834,227 853,265 823,281 787,229 757,222 722,265 698,238 673,205 633,196 612,218 571,186 559,160";
const africaCoast = "445,175 499,168 546,181 566,199 608,233 574,271 555,323 530,361 501,329 484,282 461,254 426,243 418,206";
const australiaCoast = "784,287 831,290 864,306 909,295 965,330 986,381 955,422 918,425 895,396 829,400 807,378 823,337 784,306";

const europeAsiaBorderBends = ["582,116", "567,143"];
export const continentBorders = [
  "224,247 236,233",
  `568,50 ${europeAsiaBorderBends.join(" ")} 559,160`,
];

function joinCoasts(first: string, second: string) {
  // The first coast ends where the second begins, and the polygon closes itself.
  return `${first} ${second.slice(second.indexOf(" ") + 1, second.lastIndexOf(" "))}`;
}

export const landmasses = [
  joinCoasts(northernAmericaCoast, southernAmericaCoast),
  joinCoasts(europeCoast, asiaCoast),
  africaCoast,
  australiaCoast,
];

export const regions = [
  { name: "Northern America", bonus: 5, color: "#eab86a", shape: northernAmericaCoast },
  { name: "Southern America", bonus: 2, color: "#cb8270", shape: southernAmericaCoast },
  { name: "Europe", bonus: 5, color: "#97b6dd", shape: `${europeCoast} ${europeAsiaBorderBends.join(" ")}` },
  { name: "Africa", bonus: 3, color: "#b9a779", shape: africaCoast },
  { name: "Asia", bonus: 7, color: "#99bb92", shape: `${asiaCoast} ${[...europeAsiaBorderBends].reverse().join(" ")}` },
  { name: "Oceania", bonus: 2, color: "#baa3d3", shape: australiaCoast },
];

// Territory order is persisted in army holdings, cards, and pending occupations.
const points: [name: string, x: number, y: number, region: number, island?: string][] = [
  ["Alaska", 101, 85, 0],
  ["Alberta", 124, 128, 0],
  ["Northwest Territory", 173, 65, 0],
  ["Ontario", 178, 109, 0],
  ["Quebec", 249, 98, 0],
  ["Greenland", 328, 72, 0, "303,63 328,44 353,53 363,72 342,103 316,96"],
  ["Western United States", 160, 154, 0],
  ["Eastern United States", 222, 147, 0],
  ["Central America", 197, 215, 0],
  ["Venezuela", 247, 257, 1],
  ["Brazil", 296, 275, 1],
  ["Peru", 249, 313, 1],
  ["Argentina", 271, 381, 1],
  ["Iceland", 427, 76, 2, "409,77 421,62 441,63 447,76 435,88 419,89"],
  ["Western Europe", 478, 140, 2],
  ["Scandinavia", 512, 61, 2],
  ["Northern Europe", 513, 105, 2],
  ["Great Britain", 450, 109, 2, "448,90 461,95 456,108 467,120 451,126 435,121 440,107"],
  ["Southern Europe", 527, 145, 2],
  ["North Africa", 462, 212, 3],
  ["Egypt", 531, 195, 3],
  ["Madagascar", 586, 320, 3, "589,294 601,303 595,329 581,345 573,331 580,313"],
  ["Congo", 500, 269, 3],
  ["East Africa", 564, 234, 3],
  ["South Africa", 528, 326, 3],
  ["Ural", 609, 84, 4],
  ["Siberia", 675, 62, 4],
  ["Yakutsk", 776, 77, 4],
  ["Kamchatka", 888, 78, 4],
  ["Afghanistan", 640, 142, 4],
  ["Middle East", 605, 177, 4],
  ["Ukraine", 550, 85, 2],
  ["Irkutsk", 731, 113, 4],
  ["China", 744, 171, 4],
  ["Mongolia", 782, 129, 4],
  ["Japan", 911, 157, 4, "922,134 933,140 927,158 904,181 890,178 899,160"],
  ["India", 718, 224, 4],
  ["Siam", 817, 214, 4],
  ["Indonesia", 825, 300, 5],
  ["New Guinea", 917, 326, 5],
  ["Western Australia", 853, 367, 5],
  ["Eastern Australia", 951, 389, 5],
];

// Each undirected route is listed once, under its lower territory ID.
const routes: number[][] = [
  // North America
  [1, 2, 28], [2, 3, 6], [3, 5], [4, 5, 6, 7], [5, 7],
  [13], [7, 8], [8], [9],
  // South America
  [10, 11], [11, 12, 19], [12], [],
  // Europe
  [15, 17], [16, 17, 18, 19], [16, 17, 31], [17, 18, 31], [],
  [19, 20, 30, 31],
  // Africa
  [20, 22, 23], [23, 30], [23, 24], [23, 24], [24, 30],
  [],
  // Asia and Ukraine
  [26, 29, 31, 33], [27, 32, 33, 34], [28, 32], [32, 34, 35], [30, 31, 33, 36],
  [31, 36], [], [34], [34, 36, 37], [35],
  [], [37], [38],
  // Australia
  [39, 40], [40, 41], [41], [],
];

export const connections = routes.flatMap((neighbors, from) =>
  neighbors.map((to): [number, number] => [from, to]));

export const territories = points.map(([name, x, y, region, island], id) => ({
  id, name, x, y, region, island,
  adjacent: connections.flatMap(([a, b]) => a === id ? [b] : b === id ? [a] : []),
}));

export function friendlyPath(game: { board: { owner: number | null }[]; turn: number }, from: number, to: number) {
  if (from === to || game.board[from]?.owner !== game.turn || game.board[to]?.owner !== game.turn) return false;
  const visited = new Set([from]);
  const queue = [from];
  for (const id of queue) {
    if (id === to) return true;
    for (const next of territories[id].adjacent) {
      if (game.board[next].owner === game.turn && !visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return false;
}
