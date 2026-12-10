import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } });
try {
  const { advancePlayerXp, awardHunterXp, playerXpRequirement, restoreHunterXpModel, studioXpAmount, workoutXpRemaining } =
    await server.ssrLoadModule("/src/lib/leveluplife/hunterXp.ts");
  const { xpCurve } = await server.ssrLoadModule("/src/lib/leveluplife/hunterRanks.ts");
  const legacy = { level: 99, xp: 5040, hunterXpModel: "legacy-current", hunterPromotions: [], hunterXpRewards: {}, workoutHistory: [] };
  assert.equal(restoreHunterXpModel({ level: 99, xp: 5040 }), "legacy-current");
  assert.equal(restoreHunterXpModel({ hunterXpModel: "ascension" }), "ascension");
  assert.equal(playerXpRequirement(legacy), 5050);
  assert.deepEqual(advancePlayerXp(legacy, 20), { level: 100, xp: 10, hunterXpModel: "ascension" });
  const reward = { id: "workout:one", date: "2026-12-09", label: "Guided workout", amount: 20, source: "workout" };
  const earned = awardHunterXp(legacy, reward, "2026-12-09T10:00:00Z");
  assert.equal(earned.level, 100);
  assert.equal(earned.hunterPromotions[0].to, "S");
  assert.equal(awardHunterXp(earned, reward, "2026-12-09T10:00:00Z"), earned);
  const restored = JSON.parse(JSON.stringify(earned));
  assert.equal(awardHunterXp(restored, reward, "2026-12-09T10:00:00Z"), restored);

  const multi = awardHunterXp({ ...legacy, level: 124, xp: 690, hunterXpModel: "ascension" },
    { ...reward, source: "mission", amount: 18_000 }, "2026-12-09T10:00:00Z");
  assert.deepEqual(multi.hunterPromotions.map(promotion => promotion.to), ["SS", "SSS"]);
  assert.ok(multi.xp < playerXpRequirement(multi));
  const capped = { workoutHistory: [{ date: "2026-12-09", xpEarned: 90 }], hunterXpRewards: {
    studio: { id: "studio", date: "2026-12-09", amount: 30, source: "studio", label: "Studio" },
  } };
  assert.equal(workoutXpRemaining(capped, "2026-12-09"), 40);
  assert.equal(studioXpAmount(10, 40), 40);
  assert.equal(studioXpAmount(4, 160), 40);
  assert.equal(studioXpAmount(8, 0), 0);
  const lifetimeXp = rankLevel => Array.from({ length: rankLevel - 1 }, (_, i) => xpCurve(i + 1))
    .reduce((sum, amount) => sum + amount, 0);
  assert.equal(lifetimeXp(200), 136_000);
  for (const [label, workouts, missions] of [["light", 2, 3], ["steady", 3, 5], ["active", 4, 7]]) {
    // Scenario only: 8 completed moves at an assumed 10 XP each, plus 15 XP missions.
    const weeklyXp = workouts * 8 * 10 + missions * 15;
    console.log(`${label}: ${weeklyXp} XP/week; EX in ${(lifetimeXp(200) / weeklyXp / 52).toFixed(1)} years`);
  }
  console.log("Hunter Ascension migration, multi-level XP, ledger deduplication and workout cap passed");
} finally {
  await server.close();
}
