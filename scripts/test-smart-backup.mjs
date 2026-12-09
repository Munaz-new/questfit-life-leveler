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
    commands.push(value);
    queueMicrotask(() => value.includes("//status") || value.includes("//auto") || value.includes("//disconnect")
      ? window.questFitBackupStatus({ connected: true, auto: true, scope: "guest", name: "QuestFit-Backup.qfit", lastWritten: "", status: "Ready" })
      : window.questFitFinishExport(true));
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
