import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } });
const DAY = 86_400_000;
const monday = Date.parse("2026-12-07T00:00:00Z");
try {
  const { hunterTitleProgress, rememberLegacyGateClears, validHunterTitles } =
    await server.ssrLoadModule("/src/lib/leveluplife/hunterTitles.ts");
  const { gateRewardId, refreshHunterGate, respondToGate, recordGateStage, gateWorkoutBinding } =
    await server.ssrLoadModule("/src/lib/leveluplife/hunterGate.ts");
  const { initialState, readSavedState } = await server.ssrLoadModule("/src/lib/leveluplife/savedState.ts");
  const history = Array.from({ length: 100 }, (_, index) => {
    const week = monday + Math.floor(index / 2) * 7 * DAY;
    const category = index < 50 ? "s" : "legendary";
    const earnedAt = new Date(week + index % 2 * 3 * DAY + 12 * 3_600_000).toISOString();
    return { id: `gate-reward:gate:${week}:${index % 2}`, category, earnedAt, source: "special-quest" };
  });
  const rewardMap = rewards => Object.fromEntries(rewards.map(reward => [reward.id, reward]));
  const thresholds = {
    "gate-walker": 0, "shadow-vanguard": 4, "elite-slayer": 9, "legendary-hunter": 50,
    "titan-conqueror": 54, "monarchs-champion": 59, "eternal-ascendant": 99, "beyond-the-gate": 99,
  };
  for (const [id, index] of Object.entries(thresholds)) {
    const previous = hunterTitleProgress({ hunterXpRewards: rewardMap(history.slice(0, index)) });
    assert.equal(previous.find(title => title.id === id).unlockedAt, undefined);
    const after = hunterTitleProgress({ hunterXpRewards: rewardMap(history.slice(0, index + 1).reverse()) });
    assert.equal(after.find(title => title.id === id).unlockedAt, Date.parse(history[index].earnedAt));
  }
  assert.ok(hunterTitleProgress({ hunterXpRewards: { ordinary: { id: "ordinary", source: "workout" } } })
    .every(title => title.unlockedAt === undefined));

  const hours = { wakeTime: "08:00", sleepTime: "22:00" };
  let gate = refreshHunterGate(undefined, monday, hours, "UTC", () => 0.1);
  const first = gate.weeks[0].offers[0];
  gate = respondToGate(gate, first.id, "accept", first.opensAt);
  const active = gate.weeks[0].offers[0];
  const activityId = "workout:stage-a";
  const recordedAt = first.opensAt + 10_000;
  gate = recordGateStage(gate, { startedAt: first.opensAt, hunterGate: gateWorkoutBinding(active) }, activityId, recordedAt, true);
  const workout = { activityId, partial: false, completedMoves: 3, date: "2026-12-07", protocolId: "full_body" };
  const old = { ...initialState, hunterGate: gate, workoutHistory: [workout] };
  assert.equal(rememberLegacyGateClears({ ...old, workoutHistory: [] }).hunterTitles, undefined);
  const migrated = readSavedState(JSON.stringify(old));
  assert.deepEqual(migrated.hunterTitles.legacyClears[gateRewardId(first)], { category: "s", activityIds: [activityId], completedAt: recordedAt });
  assert.equal(hunterTitleProgress(migrated)[0].unlockedAt, recordedAt);
  assert.equal(migrated.hunterInventory, undefined);
  const rolled = { ...migrated, hunterGate: refreshHunterGate(gate, monday + 21 * DAY, hours, "UTC", () => 0.3) };
  assert.equal(hunterTitleProgress(readSavedState(JSON.stringify(rolled)))[0].unlockedAt, recordedAt);
  assert.equal(validHunterTitles(migrated.hunterTitles, { ...migrated, workoutHistory: [] }), false);
  const falsified = structuredClone(migrated);
  falsified.hunterTitles.legacyClears[gateRewardId(first)].completedAt += 2000;
  assert.throws(() => readSavedState(JSON.stringify(falsified)), /Hunter titles/);
  console.log("All eight title thresholds, recorded milestone dates, Stage A migration, retained history and invalid claims passed.");
} finally {
  await server.close();
}
