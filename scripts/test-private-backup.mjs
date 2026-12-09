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
      stats: { strength: 12 }, skills: [], workoutHistory: [{ activityId: "workout:one", xpEarned: 80 }],
      routines: [], gymSchedule: { mode: "fixed", week: [], rotation: [] },
      hunterXpRewards: { "workout:one": { id: "workout:one", amount: 80, date: "2026-12-09", label: "Session", source: "workout" } },
      hunterPromotions: [{ id: "hunter-rank:SS", from: "S", to: "SS", level: 125, date: "2026-12-09T10:00:00Z" }],
      appearance: "apple-light", authToken: "must-not-export",
    },
    body: { measures: [{ id: "weight-one", value: 75 }], custom: [] },
    nutrition: { entries: [{ id: "food-one" }] },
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
  assert.equal(opened.data.appState.authToken, undefined);
  assert.equal(opened.summary.bodyEntries, 1);
  const saved = new Map();
  globalThis.localStorage = { getItem: key => saved.get(key) ?? null };
  saved.set("leveluplife.v1", JSON.stringify({ ...data.appState, onboarded: true, profile: { displayName: "Tester", isGuest: true } }));
  assert.equal(hasValidSavedProfile(), true);
  saved.set("leveluplife.v1", "corrupt");
  assert.equal(hasValidSavedProfile(), false);
  await assert.rejects(restoreBackup(opened.data, "another-account"), /same QuestFit account/);

  const encrypted = await encodeBackupData(data, "private-passphrase");
  const encryptedFile = await fileFor(encrypted.blob);
  assert.equal((await inspectBackup(encryptedFile, "private-passphrase")).data.appState.xp, 42);
  await assert.rejects(inspectBackup(encryptedFile, "incorrect"), /Incorrect password/);
  const damaged = JSON.parse(await plain.blob.text());
  damaged.payload += " ";
  await assert.rejects(inspectBackup(await fileFor(new Blob([JSON.stringify(damaged)])), ""), /integrity/);
  await assert.rejects(encodeBackupData({ ...data, body: { measures: [{ id: "same" }, { id: "same" }], custom: [] } }, ""), /repeats/);
  const tooLarge = new File([new Uint8Array(MAX_BACKUP_BYTES + 1)], "oversize.json");
  await assert.rejects(inspectBackup(tooLarge, ""), /exceeds/);
  console.log("Backup format, encrypted round trip, incorrect password, integrity, scope and duplicate checks passed");
} finally {
  await server.close();
}
