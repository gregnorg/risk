export function attackSummary({ lost, defeated, luck }: { lost: number; defeated: number; luck: string }) {
  return `Attacker lost ${lost} · Defender lost ${defeated} · Dice were ${luck}${luck === "very lucky" ? " ☘️" : ""}`;
}

// Exact outcome counts for 0, 1 or 2 defender losses, including ties won by
// the defender. Each row is one attack dice count, each column one defense count.
function odds(zero: number, one: number, two = 0) {
  const total = zero + one + two;
  const mean = (one + 2 * two) / total;
  return { mean, variance: (one + 4 * two) / total - mean ** 2 };
}

const outcomes = [
  [odds(21, 15), odds(161, 55)],
  [odds(91, 125), odds(581, 420, 295)],
  [odds(441, 855), odds(2275, 2611, 2890)],
];

export function attackLuck() {
  let expected = 0;
  let variance = 0;
  return {
    addRoll(attackDice: number, defenseDice: number) {
      const roll = outcomes[attackDice - 1][defenseDice - 1];
      expected += roll.mean;
      variance += roll.variance;
    },
    rating(defenderLosses: number) {
      const score = (defenderLosses - expected) / Math.sqrt(variance);
      if (Math.abs(score) < 0.6) return "fair";
      if (Math.abs(score) < 1.65) return score > 0 ? "lucky" : "unlucky";
      return score > 0 ? "very lucky" : "very unlucky";
    },
  };
}
