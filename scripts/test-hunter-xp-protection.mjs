import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "vite";

const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } });
try {
  const load = name => server.ssrLoadModule(`/src/lib/leveluplife/${name}.ts`);
  const { advancePlayerXp, awardHunterXp, workoutXpAllowance, studioXpAmount } = await load("hunterXp");
  const { initialState, readSavedState } = await load("savedState");
  const { encodeBackupData, inspectBackup, restoreBackup } = await load("backup");

  const date = "2026-12-09";
  const tomorrow = "2026-12-10";
  const earnedAt = date + "T12:00:00Z";
  const workout = { activityId: "workout:legacy", date, protocolId: "full_body", completedMoves: 3 };
  const legacy = { ...initialState, level: 15, xp: 42, workoutHistory: [workout], lastSummary: workout };
  const oldReward = { id: workout.activityId, date, source: "workout", label: "Full Body", amount: 40 };
  const nextReward = { ...oldReward, id: "workout:new", amount: 12 };
  const malformed = [undefined, null, -1, NaN, Infinity, -Infinity, "40", {}, 1.5, Number.MAX_SAFE_INTEGER + 1];
  const allowance = (state, day = date) => workoutXpAllowance(state, day);
  const read = state => readSavedState(JSON.stringify(state));
  const data = { scope: "guest", appState: legacy, body: null, nutrition: null, studio: null, mirrorRows: [],
    photosIncluded: false, preferences: { guest: null, mirrorOptIn: null, demoGender: null } };

  for (const invalid of malformed) {
    const badRecord = { ...workout, xpEarned: invalid };
    const raw = { ...legacy, lastSummary: badRecord, workoutHistory: [badRecord] };
    const saved = read(raw);
    assert.equal(saved.xp, 42);
    assert.deepEqual(saved.workoutHistory, [workout]);
    assert.deepEqual(saved.lastSummary, workout);
    assert.deepEqual(allowance(saved), { earned: 0, remaining: 0, uncertain: true });
    assert.deepEqual(allowance(saved, tomorrow), { earned: 0, remaining: 160, uncertain: false });
    const withLedger = read({ ...raw, hunterXpRewards: { [oldReward.id]: oldReward } });
    assert.equal(withLedger.workoutHistory[0].xpEarned, 40);
    assert.equal(withLedger.lastSummary.xpEarned, 40);
    assert.equal(withLedger.xp, 42);
    assert.deepEqual(allowance(withLedger), { earned: 40, remaining: 120, uncertain: false });

    assert.equal(advancePlayerXp(legacy, invalid), null);
    assert.equal(awardHunterXp(legacy, { ...nextReward, amount: invalid }, earnedAt), legacy);
    assert.throws(() => read({ ...legacy, xp: invalid }), /saved XP/);
    const badLedger = { ...legacy, hunterXpRewards: { [oldReward.id]: { ...oldReward, amount: invalid } } };
    assert.throws(() => read(badLedger), /Hunter XP ledger/);
    await assert.rejects(encodeBackupData({ ...data, appState: { ...legacy, xp: invalid } }, ""), /player progress|saved XP/);
    await assert.rejects(encodeBackupData({ ...data, appState: badLedger }, ""), /Hunter XP ledger/);
    await assert.rejects(restoreBackup({ ...data, appState: badLedger }, "guest"), /Hunter XP ledger/);
  }

  const withheld = awardHunterXp(legacy, { ...nextReward, amount: 0 }, earnedAt);
  assert.equal(withheld.xp, 42);
  assert.equal(withheld.level, 15);
  assert.equal(withheld.hunterXpRewards[nextReward.id].amount, 0);
  assert.equal(awardHunterXp(legacy, nextReward, earnedAt), legacy);
  assert.equal(awardHunterXp(legacy, { ...nextReward, source: "studio" }, earnedAt), legacy);
  assert.equal(awardHunterXp(withheld, nextReward, earnedAt), withheld);
  const nextDay = awardHunterXp(withheld, { ...nextReward, id: "workout:tomorrow", date: tomorrow }, earnedAt);
  assert.equal(nextDay.xp, 54);
  assert.equal(studioXpAmount(5, allowance(withheld).remaining), 0);

  for (const wrong of [{ ...oldReward, source: "studio" }, { ...oldReward, date: tomorrow },
    { ...oldReward, id: "different" }]) {
    assert.equal(allowance({ ...legacy, hunterXpRewards: { [wrong.id]: wrong } }).uncertain, true);
  }
  const known = { ...legacy, workoutHistory: [{ ...workout, xpEarned: 50 }], hunterXpRewards: { [oldReward.id]: oldReward } };
  assert.equal(allowance(known).remaining, 110);
  assert.equal(awardHunterXp({ ...known, hunterXpRewards: {} }, oldReward, earnedAt).xp, 42);
  const capped = awardHunterXp(known, { ...nextReward, amount: 110 }, earnedAt);
  assert.equal(allowance(capped).remaining, 0);
  assert.equal(awardHunterXp(capped, { ...nextReward, id: "extra", amount: 1 }, earnedAt), capped);
  assert.equal(allowance({ ...legacy, workoutHistory: [], hunterXpRewards: { [oldReward.id]: oldReward } }).remaining, 120);

  const { blob } = await encodeBackupData(data, "");
  const envelope = JSON.parse(await blob.text());
  // Exercise import validation using a valid checksum and XP fields older builds accepted.
  async function readArchive(xp, historical) {
    const payload = { ...data, appState: { ...legacy, xp, workoutHistory: [{ ...workout, xpEarned: historical }] } };
    envelope.payload = JSON.stringify(payload);
    const header = JSON.stringify([envelope.format, envelope.version, envelope.appVersion, envelope.createdAt]);
    envelope.checksum = createHash("sha256").update(header + envelope.payload).digest("hex");
    return inspectBackup(new File([JSON.stringify(envelope)], "test.qfit"), "");
  }
  assert.deepEqual((await readArchive(42, null)).data.appState.workoutHistory, [workout]);
  await assert.rejects(readArchive(null, undefined), /player progress/);
  assert.equal(advancePlayerXp({ ...legacy, xp: Number.MAX_SAFE_INTEGER }, 1), null);
  assert.ok(Number.isSafeInteger(advancePlayerXp(legacy, Number.MAX_SAFE_INTEGER - 42).level));
  console.log("Hunter XP safety passed for unknown and ledger-reconciled workouts, malformed totals and awards, restore validation, cap enforcement, and duplicate prevention.");
} finally {
  await server.close();
}
