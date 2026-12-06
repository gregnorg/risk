const northernAmericaCoast = "224,247 178,226 152,183 108,147 74,132 66,107 48,70 130,35 244,36 272,70 344,40 360,67 322,119 261,128 223,160 202,189 208,219 236,233";
const southernAmericaCoast = "236,233 262,227 306,242 352,274 326,329 291,377 278,426 255,408 248,356 226,321 214,277 224,247";
const europeCoast = "559,160 531,173 479,156 437,160 427,133 445,109 426,82 451,67 472,83 486,70 503,42 539,37 568,50";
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

const points: [name: string, x: number, y: number, region: number, marker?: [number, number]][] = [
  ["Yukon", 101, 85, 0],
  ["British Columbia", 124, 128, 0],
  ["Nunavut", 173, 65, 0],
  ["Prairies", 178, 109, 0],
  ["Labrador", 260, 105, 0],
  ["Greenland", 320, 73, 0],
  ["Great Basin", 160, 154, 0],
  ["Atlantic States", 222, 158, 0],
  ["Yucatán", 197, 215, 0],
  ["Orinoco", 247, 257, 1],
  ["Amazon", 296, 275, 1],
  ["Andes", 249, 313, 1],
  ["Patagonia", 271, 381, 1],
  ["Iceland", 444, 90, 2],
  ["Iberia", 451, 145, 2],
  ["Scandinavia", 510, 68, 2],
  ["Baltic", 548, 99, 2],
  ["Central Europe", 491, 121, 2],
  ["Black Sea", 540, 145, 2],
  ["Maghreb", 452, 196, 3],
  ["Nile", 531, 195, 3],
  ["Sahel", 483, 220, 3],
  ["Congo", 508, 265, 3],
  ["Horn of Africa", 564, 234, 3],
  ["Cape", 528, 326, 3],
  ["Urals", 568, 78, 2, [559, 70]],
  ["Yamal", 672, 62, 4],
  ["Yakutia", 776, 77, 4],
  ["Chukotka", 888, 78, 4],
  ["Caspian", 608, 141, 4],
  ["Arabia", 605, 181, 4],
  ["Pamir", 681, 146, 4],
  ["Altai", 731, 113, 4],
  ["Tibet", 744, 171, 4],
  ["Gobi", 782, 129, 4],
  ["Sakhalin", 878, 137, 4],
  ["Deccan", 718, 224, 4],
  ["Indochina", 817, 214, 4],
  ["Sundaland", 825, 300, 5],
  ["Coral Sea", 917, 326, 5],
  ["Western Australia", 853, 367, 5],
  ["Tasman", 951, 389, 5],
];

export const connections: [number, number][] = [
  // Northern America
  [0, 1], [0, 2], [1, 3], [1, 6], [2, 3], [2, 4], [2, 5],
  [3, 4], [3, 6], [3, 7], [4, 5], [4, 7], [6, 7], [6, 8],
  [7, 8],
  // Southern America
  [9, 10], [9, 11], [10, 11], [10, 12], [11, 12],
  // Europe
  [13, 14], [13, 15], [14, 17], [15, 16], [15, 17], [16, 17], [16, 18],
  [17, 18], [16, 25],
  // Africa
  [19, 20], [19, 21], [20, 21], [20, 23], [21, 22], [21, 23], [22, 23],
  [22, 24], [23, 24],
  // Asia
  [26, 27], [26, 29], [26, 32], [27, 28], [27, 34], [27, 32], [28, 35],
  [29, 30], [29, 31], [30, 31], [30, 36], [31, 32], [31, 33], [31, 36],
  [32, 33], [32, 34], [33, 34], [33, 36], [33, 37], [34, 35], [34, 37],
  [35, 37], [36, 37],
  // Oceania
  [38, 39], [38, 40], [39, 40], [39, 41], [40, 41],
  // Routes between regions
  [25, 26], [25, 29], [0, 28], [5, 13], [7, 14], [8, 9], [10, 21],
  [14, 19], [18, 20], [18, 29], [23, 30], [36, 38], [37, 39],
];
export const territories = points.map(([name, x, y, region, marker = [x, y]], id) => ({
  id, name, x, y, region, marker,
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
