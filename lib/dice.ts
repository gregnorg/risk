function tally() {
  return { faces: [0, 0, 0, 0, 0, 0], comparisons: 0, wins: 0, expected: 0 };
}

export function newDiceStats(seats: number, partial = false) {
  return { partial, players: Array.from({ length: seats }, () => ({ attack: tally(), defense: tally() })) };
}

export type DiceStats = ReturnType<typeof newDiceStats>;

// Total attacking wins across all equally likely rolls, divided by outcomes.
// Rows are 1–3 attack dice, columns are 1–2 defense dice. Ties go to defense.
const expectedAttackWins = [
  [15 / 36, 55 / 216],
  [125 / 216, 1010 / 1296],
  [855 / 1296, 8391 / 7776],
];

export function recordRoll(stats: DiceStats, attacker: number, defender: number | null,
  attack: number[], defense: number[], wins: number) {
  const comparisons = Math.min(attack.length, defense.length);
  const expected = expectedAttackWins[attack.length - 1][defense.length - 1];
  const a = stats.players[attacker].attack;
  for (const roll of attack) a.faces[roll - 1]++;
  a.comparisons += comparisons;
  a.wins += wins;
  a.expected += expected;
  if (defender !== null) {
    const d = stats.players[defender].defense;
    for (const roll of defense) d.faces[roll - 1]++;
    d.comparisons += comparisons;
    d.wins += comparisons - wins;
    d.expected += comparisons - expected;
  }
}
