import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } });
try {
  const { encodeBackupData, inspectBackup, restoreBackup, hasValidSavedProfile, MAX_BACKUP_BYTES } =
    await server.ssrLoadModule("/src/lib/leveluplife/backup.ts");
  const data = {
    scope: "guest",
    appState: {
      level: 125, xp: 42, profile: { displayName: "Tester" }, quests: [],
      stats: { strength: 12 }, skills: [], workoutHistory: [{ activityId: "workout:one", date: "2026-12-09", protocolId: "full_body", xpEarned: 80 }],
      routines: [], gymSchedule: { mode: "fixed", week: [], rotation: [] },
      hunterXpRewards: { "workout:one": { id: "workout:one", amount: 80, date: "2026-12-09", label: "Session", source: "workout" } },
      hunterPromotions: [{ id: "hunter-rank:SS", from: "S", to: "SS", level: 125, date: "2026-12-09T10:00:00Z" }],
      trainingPreferences: { durationMin: 20, focus: "mobility", updatedOn: "2026-12-09" },
      appearance: "apple-light", authToken: "must-not-export",
    },
    body: { measures: [{ id: "weight-one", value: 75, date: "2026-12-09", metric: "weight" }], custom: [] },
    nutrition: { entries: [{ id: "food-one", day: "2026-12-09", name: "Test meal", meal: "Lunch", quantity: 100, values: { kcal: 32 } }] },
    studio: { sessions: [{ d: "2026-12-09", ex: [] }] },
    mirrorRows: [], photosIncluded: false,
    preferences: { mirrorOptIn: "0", demoGender: "male", guest: "1" },
  };
  const fileFor = async blob => new File([blob], "QuestFit-Backup.json", { type: "application/json" });
  const plain = await encodeBackupData(data, "");
  const opened = await inspectBackup(await fileFor(plain.blob), "");
  assert.equal(opened.data.appState.level, 125);
  assert.equal(opened.data.appState.hunterPromotions[0].to, "SS");
  assert.equal(opened.data.appState.hunterXpRewards["workout:one"].amount, 80);
  assert.deepEqual(opened.data.appState.trainingPreferences, { durationMin: 20, focus: "mobility", updatedOn: "2026-12-09" });
  assert.equal(opened.data.appState.authToken, undefined);
  assert.equal(opened.summary.bodyEntries, 1);
  const saved = new Map();
  globalThis.localStorage = { getItem: key => saved.get(key) ?? null };
  saved.set("leveluplife.v1", JSON.stringify({ ...data.appState, onboarded: true, profile: { displayName: "Tester", isGuest: true } }));
  assert.equal(hasValidSavedProfile(), true);
  saved.set("leveluplife.v1", "corrupt");
  assert.equal(hasValidSavedProfile(), false);
  await assert.rejects(restoreBackup(opened.data, "another-account"), /same QuestFit account/);

  // The Flutter writer calls setString("gymmane_v1", jsonEncode(document)).
  // Keep the inner string intact so Flutter can still read a restored save.
  const flutterStudio = JSON.stringify({ ...data.studio, routines: [], profile: { units: "kg" } }, null, 2);
  for (const scope of ["guest", "test-account-1"]) {
    const wrapped = await encodeBackupData({ ...data, scope, studio: flutterStudio }, "private-passphrase");
    const result = await inspectBackup(await fileFor(wrapped.blob), "private-passphrase");
    assert.equal(result.data.studio, flutterStudio);
    assert.equal(result.summary.studioSessions, 1);
  }
  await assert.rejects(encodeBackupData({ ...data, studio: "{broken" }, ""), /Gym Studio.*invalid JSON/);
  await assert.rejects(encodeBackupData({ ...data, studio: JSON.stringify({ sessions: false }) }, ""), /Gym Studio.*sessions list/);
  const workspace = await server.ssrLoadModule("/src/lib/leveluplife/workspace.ts");
  globalThis.localStorage.setItem = (key, value) => saved.set(key, value);
  const guestRaw = JSON.stringify({ ...data.appState, profile: { displayName: "Guest", isGuest: true } });
  saved.set("leveluplife.v1", guestRaw);
  assert.equal(workspace.selectWorkspace("guest"), false);
  assert.equal(workspace.selectWorkspace("test-account-1"), true);
  assert.equal(workspace.workspaceKey("leveluplife.v1"), "leveluplife.v1");
  assert.throws(() => workspace.assertBackupWorkspace("test-account-1"), /matching QuestFit profile/);
  assert.equal(saved.get("leveluplife.v1"), guestRaw);

  const encrypted = await encodeBackupData(data, "private-passphrase");
  const encryptedFile = await fileFor(encrypted.blob);
  assert.equal((await inspectBackup(encryptedFile, "private-passphrase")).data.appState.xp, 42);
  await assert.rejects(inspectBackup(encryptedFile, "incorrect"), /Incorrect password/);
  const damaged = JSON.parse(await plain.blob.text());
  damaged.payload += " ";
  await assert.rejects(inspectBackup(await fileFor(new Blob([JSON.stringify(damaged)])), ""), /integrity/);
  await assert.rejects(encodeBackupData({ ...data, body: { measures: [data.body.measures[0], data.body.measures[0]], custom: [] } }, ""), /repeats/);
  await assert.rejects(encodeBackupData({ ...data, appState: { ...data.appState, workoutHistory: [null] } }, ""), /history/);
  await assert.rejects(encodeBackupData({ ...data, appState: { ...data.appState, routines: [{ id: "broken" }] } }, ""), /routines/);
  await assert.rejects(encodeBackupData({ ...data, nutrition: { entries: [null] } }, ""), /invalid/);
  const { readSavedState } = await server.ssrLoadModule("/src/lib/leveluplife/savedState.ts");
  const legacy = readSavedState(JSON.stringify({ level: 16, xp: 200, lastSummary: data.appState.workoutHistory[0] }));
  assert.equal(legacy.hunterXpModel, "legacy-current");
  assert.equal(legacy.xp, 200);
  assert.deepEqual(legacy.workoutHistory, data.appState.workoutHistory);
  assert.throws(() => readSavedState("null"));
  const tooLarge = new File([new Uint8Array(MAX_BACKUP_BYTES + 1)], "oversize.json");
  await assert.rejects(inspectBackup(tooLarge, ""), /exceeds/);
  console.log("Backup format, encrypted round trip, incorrect password, integrity, scope and duplicate checks passed");
} finally {
  await server.close();
}
