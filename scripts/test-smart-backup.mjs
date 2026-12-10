import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } });
try {
  const { backupDestinationStatus, connectBackupDestination, disconnectBackupDestination,
    setAutomaticBackup, updateBackupDestination } = await server.ssrLoadModule("/src/lib/leveluplife/saveDeviceFile.ts");
  const commands = [];
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { userAgent: "QuestFitAndroid/1.28" } });
  globalThis.window = {};
  globalThis.location = { set href(value) {
    const url = new URL(value);
    const transfer = url.searchParams.get("transfer");
    if (transfer) {
      assert.equal(url.searchParams.get("size"), "6");
      url.searchParams.delete("transfer");
      url.searchParams.delete("size");
      assert.equal(window.questFitReadExport(0, "stale"), null);
      assert.equal(atob(window.questFitReadExport(0, transfer)), "backup");
      window.questFitFinishExport(false, "Stale callback", "wrong-id");
    }
    commands.push(url.href);
    queueMicrotask(() => transfer ? window.questFitFinishExport(true, "Saved", transfer)
      : window.questFitBackupStatus({ connected: true, auto: true, scope: "guest", name: "QuestFit-Backup.qfit", lastWritten: "", status: "Ready" }));
  } };
  const status = await backupDestinationStatus();
  assert.equal(status.scope, "guest");
  await setAutomaticBackup("guest", true);
  await connectBackupDestination(new Blob(["backup"]), "guest");
  await updateBackupDestination(new Blob(["backup"]), "guest");
  await disconnectBackupDestination("guest");
  assert.deepEqual(commands, [
    "questfit-backup://status?scope=",
    "questfit-backup://auto?scope=guest&enabled=1",
    "questfit-backup://connect?scope=guest",
    "questfit-backup://update?scope=guest",
    "questfit-backup://disconnect?scope=guest",
  ]);
  assert.equal(window.questFitReadExport, undefined);
  console.log("Android backup command sequencing and callbacks passed");
} finally { await server.close(); }
