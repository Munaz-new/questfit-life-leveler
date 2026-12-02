const promotions = [
  { rank: "E", level: 1 },
  { rank: "D", level: 15 },
  { rank: "C", level: 30 },
  { rank: "B", level: 50 },
  { rank: "A", level: 75 },
  { rank: "S", level: 100 },
] as const;

export function hunterProgress(level: number) {
  const nextIndex = promotions.findIndex(promotion => promotion.level > level);
  const currentIndex = nextIndex < 0 ? promotions.length - 1 : Math.max(0, nextIndex - 1);
  return { rank: promotions[currentIndex].rank, next: promotions[nextIndex] };
}
