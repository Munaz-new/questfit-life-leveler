import { backupMirrorRows, replaceMirrorRows, validateMirrorRows, type MirrorRow } from "./progressMirror";
import type { AppState } from "./types";

export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;
const FORMAT = "questfit-private-backup";
const VERSION = 1;
const APP_VERSION = "1.29";
const LAST_EXPORT_KEY = "questfit.backup.lastExport";
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

const appKeys = [
  "appearance", "onboarded", "profile", "level", "xp", "hunterXpModel", "hunterXpRewards",
  "hunterPromotions", "streak", "quests", "stats", "skills", "progressionRewards",
  "checkin", "sittingHoursToday", "lastSessionDate", "lastMoves", "activeSession",
  "lastSummary", "workoutHistory", "routines", "favoriteExerciseIds", "gymSchedule",
  "workoutScheduleHistory", "journalNotes", "muscleTargets", "journalEntries",
  "adaptiveBoost", "recentCompletion", "dailyPlan", "adaptiveInput", "dayRecords",
] as const satisfies readonly (keyof AppState)[];

type BackupData = {
  scope: string;
  appState: Partial<AppState>;
  body: unknown;
  nutrition: unknown;
  studio: unknown;
  mirrorRows: MirrorRow[];
  photosIncluded: boolean;
  preferences: { mirrorOptIn: string | null; demoGender: string | null; guest: string | null };
};

type Envelope = {
  format: typeof FORMAT;
  version: typeof VERSION;
  appVersion: string;
  createdAt: string;
  encrypted: boolean;
  payload?: string;
  checksum?: string;
  salt?: string;
  iv?: string;
  iterations?: number;
  ciphertext?: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const validPreferences = (value: unknown) => isRecord(value) &&
  ["mirrorOptIn", "guest"].every(key => value[key] === null || value[key] === "0" || value[key] === "1") &&
  [null, "male", "female"].includes(value.demoGender as string | null);
const parseStored = (key: string): unknown => {
  const value = localStorage.getItem(key);
  return value === null ? null : JSON.parse(value);
};
const keyFor = (kind: "body" | "nutrition" | "studio", scope: string) =>
  kind === "studio" ? `flutter.questfit-${scope}.gymmane_v1` : `questfit.${kind}.v1.${scope}`;

function safeAppState(value: unknown): Partial<AppState> {
  if (!isRecord(value)) throw new Error("The backup has no valid QuestFit progress.");
  const state: Record<string, unknown> = {};
  for (const key of appKeys) if (Object.hasOwn(value, key)) state[key] = value[key];
  if (!Number.isInteger(state.level) || Number(state.level) < 1 || !Number.isInteger(state.xp) || Number(state.xp) < 0 ||
      !isRecord(state.stats) || !Array.isArray(state.skills) || !Array.isArray(state.quests) ||
      !Array.isArray(state.workoutHistory) || !Array.isArray(state.routines) || !isRecord(state.gymSchedule))
    throw new Error("The backup has invalid player progress.");
  const history = state.workoutHistory as Record<string, unknown>[];
  const ids = history.map(row => row?.activityId).filter((id): id is string => typeof id === "string");
  if (new Set(ids).size !== ids.length) throw new Error("The backup repeats a workout activity ID.");
  for (const key of ["quests", "skills", "routines"] as const) {
    const rows = state[key] as { id?: unknown }[];
    const ids = rows.map(row => row?.id).filter((id): id is string => typeof id === "string");
    if (new Set(ids).size !== ids.length) throw new Error(`The backup repeats ${key} IDs.`);
  }
  if (state.hunterXpRewards !== undefined) {
    if (!isRecord(state.hunterXpRewards) || Object.entries(state.hunterXpRewards).some(([id, value]) =>
      !isRecord(value) || value.id !== id || !Number.isInteger(value.amount) || Number(value.amount) < 0 ||
      typeof value.date !== "string" || typeof value.label !== "string" ||
      !["workout", "studio", "mission", "quest"].includes(String(value.source))))
      throw new Error("The backup has an invalid Hunter XP ledger.");
  }
  if (state.hunterPromotions !== undefined) {
    if (!Array.isArray(state.hunterPromotions) ||
        state.hunterPromotions.some(row => !isRecord(row) || typeof row.to !== "string" ||
          row.id !== `hunter-rank:${row.to}` || typeof row.from !== "string" ||
          !Number.isInteger(row.level) || typeof row.date !== "string") ||
        new Set(state.hunterPromotions.map((row: { id?: string }) => row.id)).size !== state.hunterPromotions.length)
      throw new Error("The backup has invalid or duplicate rank promotions.");
  }
  return state as Partial<AppState>;
}

function validateData(value: unknown): BackupData {
  if (!isRecord(value) || typeof value.scope !== "string" || !/^(guest|[a-zA-Z0-9_-]{8,128})$/.test(value.scope) ||
      typeof value.photosIncluded !== "boolean" || !validateMirrorRows(value.mirrorRows) ||
      !validPreferences(value.preferences) ||
      (value.body !== null && (!isRecord(value.body) || !Array.isArray(value.body.measures) || !Array.isArray(value.body.custom))) ||
      (value.nutrition !== null && (!isRecord(value.nutrition) || !Array.isArray(value.nutrition.entries))) ||
      (value.studio !== null && (!isRecord(value.studio) || (value.studio.sessions !== undefined && !Array.isArray(value.studio.sessions)))))
    throw new Error("The backup contains invalid or unsupported data.");
  const appState = safeAppState(value.appState);
  for (const [section, key] of [[value.body, "measures"], [value.nutrition, "entries"]] as const) {
    if (isRecord(section) && Array.isArray(section[key])) {
      const ids = section[key].map((row: { id?: unknown }) => row?.id).filter((id: unknown): id is string => typeof id === "string");
      if (new Set(ids).size !== ids.length) throw new Error("The backup repeats body or nutrition record IDs.");
    }
  }
  if (isRecord(value.studio) && Array.isArray(value.studio.sessions)) {
    const fingerprints = value.studio.sessions.map(row => JSON.stringify(row));
    if (new Set(fingerprints).size !== fingerprints.length) throw new Error("The backup repeats Gym Studio sessions.");
  }
  if (value.mirrorRows.some(row => row.kind === "photo") && !value.photosIncluded)
    throw new Error("The backup photo setting is inconsistent.");
  return { ...value, appState } as BackupData;
}

export async function collectBackupData(scope: string, includePhotos: boolean): Promise<BackupData> {
  return validateData({
    scope,
    appState: parseStored("leveluplife.v1"),
    body: parseStored(keyFor("body", scope)),
    nutrition: parseStored(keyFor("nutrition", scope)),
    studio: parseStored(keyFor("studio", scope)),
    mirrorRows: await backupMirrorRows(includePhotos),
    photosIncluded: includePhotos,
    preferences: {
      mirrorOptIn: localStorage.getItem("leveluplife.mirror.optin"),
      demoGender: localStorage.getItem("leveluplife.demoGender"),
      guest: scope === "guest" ? localStorage.getItem("leveluplife.guest") : null,
    },
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  let result = "";
  for (let offset = 0; offset < bytes.length; offset += 32768)
    result += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
  return btoa(result);
}
function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
const bufferOf = (bytes: Uint8Array): ArrayBuffer => Uint8Array.from(bytes).buffer as ArrayBuffer;
async function digest(value: string): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))))
    .map(byte => byte.toString(16).padStart(2, "0")).join("");
}
function header(envelope: Envelope) {
  return JSON.stringify([envelope.format, envelope.version, envelope.appVersion, envelope.createdAt]);
}
async function passwordKey(password: string, salt: Uint8Array, iterations: number) {
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: bufferOf(salt), iterations }, material,
    { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function createBackup(scope: string, includePhotos: boolean, password: string): Promise<{ blob: Blob; summary: ReturnType<typeof backupSummary> }> {
  const data = await collectBackupData(scope, includePhotos);
  return encodeBackupData(data, password);
}

export async function encodeBackupData(data: BackupData, password: string): Promise<{ blob: Blob; summary: ReturnType<typeof backupSummary> }> {
  data = validateData(data);
  const payload = JSON.stringify(data);
  const envelope: Envelope = { format: FORMAT, version: VERSION, appVersion: APP_VERSION, createdAt: new Date().toISOString(), encrypted: Boolean(password) };
  if (password) {
    if (password.length < 8) throw new Error("Use a backup password of at least 8 characters.");
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    envelope.salt = bytesToBase64(salt);
    envelope.iv = bytesToBase64(iv);
    envelope.iterations = 310000;
    const key = await passwordKey(password, salt, envelope.iterations);
    envelope.ciphertext = bytesToBase64(new Uint8Array(await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: bufferOf(iv), additionalData: encoder.encode(header(envelope)) }, key, encoder.encode(payload))));
  } else {
    envelope.payload = payload;
    envelope.checksum = await digest(header(envelope) + payload);
  }
  const blob = new Blob([JSON.stringify(envelope)], { type: "application/json" });
  if (blob.size > MAX_BACKUP_BYTES) throw new Error("Backup exceeds 32 MB. Try excluding progress photos.");
  return { blob, summary: backupSummary(data) };
}

export async function inspectBackup(file: File, password: string): Promise<{ data: BackupData; summary: ReturnType<typeof backupSummary>; createdAt: string; encrypted: boolean }> {
  if (file.size > MAX_BACKUP_BYTES) throw new Error("This backup exceeds the 32 MB import limit.");
  let envelope: Envelope;
  try { envelope = JSON.parse(await file.text()) as Envelope; }
  catch { throw new Error("The selected file is not valid JSON."); }
  if (envelope?.format !== FORMAT || envelope.version !== VERSION || typeof envelope.appVersion !== "string" ||
      typeof envelope.encrypted !== "boolean" || !Number.isFinite(Date.parse(envelope.createdAt)))
    throw new Error("This is not a supported QuestFit backup version.");
  let payload: string;
  if (envelope.encrypted) {
    if (!password) throw new Error("Enter this backup’s password to preview it.");
    if (envelope.iterations !== 310000 || typeof envelope.salt !== "string" || typeof envelope.iv !== "string" || typeof envelope.ciphertext !== "string")
      throw new Error("The encrypted backup header is invalid.");
    try {
      const salt = base64ToBytes(envelope.salt);
      const iv = base64ToBytes(envelope.iv);
      if (salt.length !== 16 || iv.length !== 12) throw new Error();
      const key = await passwordKey(password, salt, envelope.iterations);
      payload = decoder.decode(await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: bufferOf(iv), additionalData: encoder.encode(header(envelope)) }, key, bufferOf(base64ToBytes(envelope.ciphertext))));
    } catch { throw new Error("Incorrect password or damaged encrypted backup."); }
  } else {
    if (typeof envelope.payload !== "string" || typeof envelope.checksum !== "string" ||
        await digest(header(envelope) + envelope.payload) !== envelope.checksum)
      throw new Error("Backup integrity check failed.");
    payload = envelope.payload;
  }
  let parsed: unknown;
  try { parsed = JSON.parse(payload); }
  catch { throw new Error("Backup contents are damaged."); }
  const data = validateData(parsed);
  return { data, summary: backupSummary(data), createdAt: envelope.createdAt, encrypted: envelope.encrypted };
}

export function backupSummary(data: BackupData) {
  return {
    workouts: data.appState.workoutHistory?.length ?? 0,
    routines: data.appState.routines?.length ?? 0,
    xpAwards: Object.keys(data.appState.hunterXpRewards ?? {}).length,
    promotions: data.appState.hunterPromotions?.length ?? 0,
    bodyEntries: isRecord(data.body) && Array.isArray(data.body.measures) ? data.body.measures.length : 0,
    nutritionEntries: isRecord(data.nutrition) && Array.isArray(data.nutrition.entries) ? data.nutrition.entries.length : 0,
    mirrorEntries: data.mirrorRows.length,
    photos: data.mirrorRows.filter(row => row.kind === "photo").length,
    studioSessions: isRecord(data.studio) && Array.isArray(data.studio.sessions) ? data.studio.sessions.length : 0,
  };
}

function snapshotDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("questfit-backup-recovery", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("snapshots");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function saveRecoverySnapshot(data: BackupData | null) {
  const db = await snapshotDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("snapshots", "readwrite");
      transaction.objectStore("snapshots").put({ createdAt: new Date().toISOString(), data }, "latest");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error("Could not save recovery snapshot."));
    });
  } finally { db.close(); }
}

export async function loadRecoverySnapshot(scope: string) {
  const db = await snapshotDatabase();
  try {
    const saved = await new Promise<unknown>((resolve, reject) => {
      const transaction = db.transaction("snapshots", "readonly");
      const request = transaction.objectStore("snapshots").get("latest");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    if (!isRecord(saved) || typeof saved.createdAt !== "string") return null;
    if (saved.data === null) return null;
    const data = validateData(saved.data);
    return data.scope === scope ? { data, summary: backupSummary(data), createdAt: saved.createdAt, encrypted: false } : null;
  } finally { db.close(); }
}

function writeStorage(data: BackupData) {
  const values: [string, unknown][] = [
    ["leveluplife.v1", data.appState],
    [keyFor("body", data.scope), data.body],
    [keyFor("nutrition", data.scope), data.nutrition],
    [keyFor("studio", data.scope), data.studio],
  ];
  for (const [key, value] of values) value === null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value));
  for (const [key, value] of [
    ["leveluplife.mirror.optin", data.preferences.mirrorOptIn],
    ["leveluplife.demoGender", data.preferences.demoGender],
    ["leveluplife.guest", data.preferences.guest],
  ] as const) value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value);
}

export async function restoreBackup(data: BackupData, currentScope: string): Promise<void> {
  if (data.scope !== currentScope) throw new Error("Restore with the same QuestFit account or guest profile used to create this backup.");
  data = validateData(data);
  const keys = ["leveluplife.v1", keyFor("body", currentScope), keyFor("nutrition", currentScope),
    keyFor("studio", currentScope), "leveluplife.mirror.optin", "leveluplife.demoGender", "leveluplife.guest"];
  const original = keys.map(key => [key, localStorage.getItem(key)] as const);
  const before = original[0][1] === null ? null : await collectBackupData(currentScope, true);
  const mirrorBefore = before?.mirrorRows ?? await backupMirrorRows(true);
  await saveRecoverySnapshot(before);
  try {
    writeStorage(data);
    await replaceMirrorRows(data.mirrorRows, !data.photosIncluded);
  } catch (error) {
    try {
      for (const [key, value] of original) value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value);
      await replaceMirrorRows(mirrorBefore);
    }
    catch { throw new Error("Restore failed. Your recovery snapshot is saved on this device; do not clear app storage."); }
    throw error;
  }
}

export function hasValidSavedProfile(): boolean {
  try {
    const raw = localStorage.getItem("leveluplife.v1");
    if (!raw) return false;
    const state = safeAppState(JSON.parse(raw));
    return state.onboarded === true && isRecord(state.profile) && typeof state.profile.displayName === "string";
  } catch { return false; }
}

export function lastExportDate(): string | null {
  try { return localStorage.getItem(LAST_EXPORT_KEY); } catch { return null; }
}
export function recordExportDate() {
  localStorage.setItem(LAST_EXPORT_KEY, new Date().toISOString());
}
