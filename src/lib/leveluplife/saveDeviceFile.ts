// Android asks for a destination with its document picker and reads bounded chunks.
declare global {
  interface Window {
    questFitReadExport?: (offset: number, transfer: string) => string | null;
    questFitFinishExport?: (saved: boolean, message: string, transfer: string) => void;
    questFitBackupStatus?: (status: AndroidBackupStatus) => void;
  }
}
export type AndroidBackupStatus = {
  connected: boolean;
  auto: boolean;
  scope: string;
  name: string;
  lastWritten: string;
  status: string;
};
export const isQuestFitAndroid = () => typeof navigator !== "undefined" && navigator.userAgent.includes("QuestFitAndroid/");
let nativeQueue: Promise<unknown> = Promise.resolve();
function enqueueNative<T>(work: () => Promise<T>): Promise<T> {
  const result = nativeQueue.then(work, work);
  nativeQueue = result.catch(() => {});
  return result;
}

function backupCommand(action: string, scope = "", enabled?: boolean): Promise<AndroidBackupStatus> {
  return enqueueNative(() => new Promise((resolve, reject) => {
    if (!isQuestFitAndroid()) { reject(new Error("Choose a device or Drive location on Android. Browser downloads remain available.")); return; }
    const timeout = setTimeout(() => { delete window.questFitBackupStatus; reject(new Error("Android backup controls did not respond.")); }, 10000);
    window.questFitBackupStatus = status => { clearTimeout(timeout); delete window.questFitBackupStatus; resolve(status); };
    location.href = `questfit-backup://${action}?scope=${encodeURIComponent(scope)}${enabled === undefined ? "" : `&enabled=${enabled ? "1" : "0"}`}`;
  }));
}

export const backupDestinationStatus = () => backupCommand("status");
export const setAutomaticBackup = (scope: string, enabled: boolean) => backupCommand("auto", scope, enabled);
export const disconnectBackupDestination = (scope: string) => backupCommand("disconnect", scope);

function transferDocument(blob: Blob, command: string) {
  return enqueueNative(async () => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const transfer = crypto.randomUUID();
    window.questFitReadExport = (offset, id) => id === transfer
      ? btoa(String.fromCharCode(...bytes.subarray(offset, offset + 32768))) : null;
    return new Promise<boolean>((resolve, reject) => {
      window.questFitFinishExport = (saved, message, id) => {
        if (id !== transfer) return;
        delete window.questFitReadExport;
        delete window.questFitFinishExport;
        saved ? resolve(true) : reject(new Error(message || "The document could not be saved."));
      };
      location.href = `${command}&transfer=${transfer}&size=${bytes.length}`;
    });
  });
}

function sendBackupBlob(blob: Blob, scope: string, action: "connect" | "update") {
  if (!isQuestFitAndroid()) return Promise.reject(new Error("A saved destination requires the Android app."));
  return transferDocument(blob, `questfit-backup://${action}?scope=${encodeURIComponent(scope)}`);
}

export const connectBackupDestination = (blob: Blob, scope: string) => sendBackupBlob(blob, scope, "connect");
export const updateBackupDestination = (blob: Blob, scope: string) => sendBackupBlob(blob, scope, "update");
export async function saveDeviceFile(blob: Blob, name: string): Promise<boolean> {
  if (isQuestFitAndroid()) return transferDocument(blob, "questfit-export://save?name=" + encodeURIComponent(name));
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return false;
}
