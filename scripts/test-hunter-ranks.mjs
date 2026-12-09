import assert from "node:assert/strict";
import {
  appendHunterPromotions, earnedHunterPromotions, hunterProgress,
  hunterRankMilestones, legacyXpCurve, xpCurve, xpUntilHunterRank,
} from "../src/lib/leveluplife/hunterRanks.ts";

const date = "2026-12-08T10:00:00.000Z";
assert.deepEqual(hunterRankMilestones.map(rank => rank.level), [1, 15, 30, 50, 75, 100, 125, 150, 200]);
assert.equal(hunterProgress(100).rank, "S");
assert.equal(hunterProgress(125).rank, "SS");
assert.equal(hunterProgress(150).rank, "SSS");
assert.equal(hunterProgress(200).rank, "EX");
assert.equal(hunterProgress(250).next, undefined);
assert.equal(xpUntilHunterRank(200, 0), null);
assert.equal(legacyXpCurve(100), 5100);
assert.equal(xpCurve(100), 700);
assert.equal(xpUntilHunterRank(99, 5040, legacyXpCurve(99)), 10);

for (const milestone of hunterRankMilestones.slice(1)) {
  const before = milestone.level - 1;
  assert.equal(hunterProgress(before).next?.rank, milestone.rank);
  assert.equal(xpUntilHunterRank(before, xpCurve(before) - 1), 1);
  assert.equal(hunterProgress(milestone.level).rank, milestone.rank);
  assert.equal(xpUntilHunterRank(milestone.level, 0),
    hunterProgress(milestone.level).next
      ? Array.from({ length: hunterProgress(milestone.level).next.level - milestone.level }, (_, i) => xpCurve(milestone.level + i)).reduce((sum, xp) => sum + xp, 0)
      : null);
}

const multi = earnedHunterPromotions(14, 51, date);
assert.deepEqual(multi.map(promotion => [promotion.from, promotion.to]), [["E", "D"], ["D", "C"], ["C", "B"]]);
assert.deepEqual(earnedHunterPromotions(50, 50, date), []);
const saved = appendHunterPromotions([], 14, 15, date);
assert.equal(saved[0].date, date);
assert.equal(appendHunterPromotions(saved, 14, 15, date), saved);
const restored = JSON.parse(JSON.stringify(saved));
assert.equal(appendHunterPromotions(restored, 14, 15, date), restored);
const acknowledged = [{ ...saved[0], celebratedAt: date }];
assert.equal(appendHunterPromotions(acknowledged, 14, 15, date), acknowledged);
assert.deepEqual(appendHunterPromotions([], 100, 200, date).map(promotion => promotion.to), ["SS", "SSS", "EX"]);
console.log("Hunter rank boundaries, XP requirements, promotion carryover and deduplication passed");
