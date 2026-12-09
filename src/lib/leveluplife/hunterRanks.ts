export const hunterRankMilestones = [
  { rank: "E", level: 1, title: "Beginner" },
  { rank: "D", level: 15, title: "Rising Hunter" },
  { rank: "C", level: 30, title: "Skilled Hunter" },
  { rank: "B", level: 50, title: "Elite Hunter" },
  { rank: "A", level: 75, title: "Master Hunter" },
  { rank: "S", level: 100, title: "Legendary Hunter" },
  { rank: "SS", level: 125, title: "National Hunter" },
  { rank: "SSS", level: 150, title: "Monarch" },
  { rank: "EX", level: 200, title: "Transcendent" },
] as const;

export type HunterRank = (typeof hunterRankMilestones)[number]["rank"];
export interface HunterPromotion {
  id: string;
  from: HunterRank;
  to: HunterRank;
  level: number;
  date: string;
  celebratedAt?: string;
}

export function legacyXpCurve(level: number) {
  return 100 + level * 50;
}

// Ascension caps the cost of new levels without changing earned XP amounts.
export function xpCurve(level: number) {
  return Math.min(legacyXpCurve(level), 700);
}

export function hunterProgress(level: number) {
  const nextIndex = hunterRankMilestones.findIndex(promotion => promotion.level > level);
  const currentIndex = nextIndex < 0 ? hunterRankMilestones.length - 1 : Math.max(0, nextIndex - 1);
  return { rank: hunterRankMilestones[currentIndex].rank, next: hunterRankMilestones[nextIndex] };
}

export function earnedHunterPromotions(fromLevel: number, toLevel: number, date: string): HunterPromotion[] {
  if (toLevel <= fromLevel) return [];
  let from = hunterProgress(fromLevel).rank;
  return hunterRankMilestones.filter(milestone => milestone.level > fromLevel && milestone.level <= toLevel)
    .map(milestone => {
      const promotion: HunterPromotion = {
        id: `hunter-rank:${milestone.rank}`,
        from,
        to: milestone.rank,
        level: milestone.level,
        date,
      };
      from = milestone.rank;
      return promotion;
    });
}

export function appendHunterPromotions(existing: HunterPromotion[], fromLevel: number, toLevel: number, date: string): HunterPromotion[] {
  const earned = earnedHunterPromotions(fromLevel, toLevel, date)
    .filter(promotion => !existing.some(saved => saved.id === promotion.id));
  return earned.length ? [...existing, ...earned] : existing;
}

export function xpUntilHunterRank(level: number, xp: number, currentLevelRequirement = xpCurve(level)): number | null {
  const next = hunterProgress(level).next;
  if (!next) return null;
  let remaining = currentLevelRequirement - xp;
  for (let nextLevel = level + 1; nextLevel < next.level; nextLevel += 1) {
    remaining += xpCurve(nextLevel);
  }
  return Math.max(0, remaining);
}
