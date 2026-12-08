export const hunterRankMilestones = [
  { rank: "E", level: 1 },
  { rank: "D", level: 15 },
  { rank: "C", level: 30 },
  { rank: "B", level: 50 },
  { rank: "A", level: 75 },
  { rank: "S", level: 100 },
] as const;

// This is the player-level requirement used when awarding Hunter XP.
export function xpCurve(level: number) {
  return 100 + level * 50;
}

export function hunterProgress(level: number) {
  const nextIndex = hunterRankMilestones.findIndex(promotion => promotion.level > level);
  const currentIndex = nextIndex < 0 ? hunterRankMilestones.length - 1 : Math.max(0, nextIndex - 1);
  return { rank: hunterRankMilestones[currentIndex].rank, next: hunterRankMilestones[nextIndex] };
}

export function xpUntilHunterRank(level: number, xp: number): number | null {
  const next = hunterProgress(level).next;
  if (!next) return null;
  let remaining = xpCurve(level) - xp;
  for (let nextLevel = level + 1; nextLevel < next.level; nextLevel += 1) {
    remaining += xpCurve(nextLevel);
  }
  return Math.max(0, remaining);
}
