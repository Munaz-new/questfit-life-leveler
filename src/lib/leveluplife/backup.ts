import { hunterTitleProgress } from "./hunterTitles";
import { coinBalance, ownedItems } from "./hunterInventory";
import { reconcileWorkoutXp } from "./hunterXp";
import { assertBackupWorkspace, workspaceKey } from "./workspace";
import { backupMirrorRows, replaceMirrorRows, validateMirrorRows, type MirrorRow } from "./progressMirror";
import { initialState, readSavedState, validateSavedState } from "./savedState";
import { validBodyRecord, validNutritionRecord } from "../wellness/records";
import type { AppState } from "./types";

export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;
const FORMAT = "questfit-private-backup";
const VERSION = 1;
const APP_VERSION = "1.31";
const PENDING_RESTORE = "questfit.backup.pendingRestore";
const LAST_EXPORT_KEY = "questfit.backup.lastExport";
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

const appKeys = [
  "appearance", "onboarded", "profile", "level", "xp", "hunterXpModel", "hunterXpRewards",
  "hunterPromotions", "hunterGate", "hunterSession", "hunterBoss", "bossSession", "pausedBossSessions", "hunterInstructor", "voiceCoach", "hunterInventory", "hunterTitles", "streak", "quests", "stats", "skills", "progressionRewards",
  "checkin", "sittingHoursToday", "lastSessionDate", "lastMoves", "activeSession",
  "lastSummary", "workoutHistory", "routines", "favoriteExerciseIds", "gymSchedule", "trainingPreferences",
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
function checkPreferences(value: unknown) {
  if (!isRecord(value)) throw new Error("Backup preferences are invalid.");
  for (const key of ["mirrorOptIn", "guest"]) {
    if (value[key] !== null && value[key] !== "0" && value[key] !== "1")
      throw new Error(`Backup preferences.${key} is invalid.`);
  }
  if (![null, "male", "female"].includes(value.demoGender as string | null))
    throw new Error("Backup preferences.demoGender is invalid.");
}

function checkWellness(section: "body" | "nutrition", value: unknown) {
  const valid = section === "body" ? validBodyRecord : validNutritionRecord;
  if (value === null || valid(value)) return;
  const required = section === "body" ? "measures" : "entries";
  if (isRecord(value)) {
    // Reuse the live storage validator to locate the bad field without including
    // measurement values, food names or journal text in an error message.
    for (const [key, data] of Object.entries(value)) {
      const test = (field: unknown) => valid({ [required]: [], [key]: field });
      if (test(data)) continue;
      const index = Array.isArray(data) ? data.findIndex(row => !test([row])) : -1;
      throw new Error(`Backup ${section}.${key}${index < 0 ? "" : `[${index}]`} is invalid.`);
    }
  }
  throw new Error(`Backup ${section}.${required} is missing or invalid.`);
}

const parseStored = (key: string): unknown => {
  const value = localStorage.getItem(key);
  try { return value === null ? null : JSON.parse(value); }
  catch { throw new Error(`Invalid saved JSON in ${key.startsWith("flutter.") ? "Gym Studio" : key.split(".")[1]}.`); }
};
const keyFor = (kind: "body" | "nutrition" | "studio", scope: string) =>
  kind === "studio" ? `flutter.questfit-${scope}.gymmane_v1` : `questfit.${kind}.v1.${scope}`;

// Flutter SharedPreferences encodes the Studio JSON document as a string.
// Older QuestFit saves also contain the document directly.
function studioDocument(value: unknown): Record<string, unknown> {
  let document: unknown = value;
  if (typeof value === "string") {
    try { document = JSON.parse(value); }
    catch { throw new Error("Gym Studio contains invalid JSON inside its saved document."); }
  }
  if (document === null || typeof document !== "object" || Array.isArray(document))
    throw new Error("Gym Studio has an invalid saved document.");
  const studio = document as Record<string, unknown>;
  if (studio.sessions !== undefined && !Array.isArray(studio.sessions))
    throw new Error("Gym Studio has an invalid sessions list.");
  return studio;
}

function safeAppState(value: unknown): Partial<AppState> {
  if (!isRecord(value)) throw new Error("The backup has no valid QuestFit progress.");
  const state: Record<string, unknown> = {};
  for (const key of appKeys) if (Object.hasOwn(value, key)) state[key] = value[key];
  if (!Number.isInteger(state.level) || Number(state.level) < 1 || !Number.isInteger(state.xp) || Number(state.xp) < 0 ||
      !isRecord(state.stats) || !Array.isArray(state.skills) || !Array.isArray(state.quests) ||
      !Array.isArray(state.workoutHistory) || !Array.isArray(state.routines) || !isRecord(state.gymSchedule))
    throw new Error("The backup has invalid player progress.");
  validateSavedState(state);
  const ids = state.workoutHistory.map(row => row?.activityId).filter((id): id is string => typeof id === "string");
  if (new Set(ids).size !== ids.length) throw new Error("The backup repeats a workout activity ID.");
  for (const key of ["quests", "skills", "routines"] as const) {
    const rows = state[key] as { id?: unknown }[];
    const ids = rows.map(row => row?.id).filter((id): id is string => typeof id === "string");
    if (new Set(ids).size !== ids.length) throw new Error(`The backup repeats ${key} IDs.`);
  }
  if (state.hunterPromotions !== undefined) {
    if (!Array.isArray(state.hunterPromotions) ||
        state.hunterPromotions.some(row => !isRecord(row) || typeof row.to !== "string" ||
          row.id !== `hunter-rank:${row.to}` || typeof row.from !== "string" ||
          !Number.isInteger(row.level) || typeof row.date !== "string") ||
        new Set(state.hunterPromotions.map((row: { id?: string }) => row.id)).size !== state.hunterPromotions.length)
      throw new Error("The backup has invalid or duplicate rank promotions.");
  }
  if (state.trainingPreferences !== undefined && (!isRecord(state.trainingPreferences) ||
      ![5, 10, 20, 30, 40].includes(state.trainingPreferences.durationMin as number) ||
      !["balanced", "strength", "endurance", "mobility"].includes(String(state.trainingPreferences.focus)) ||
      (state.trainingPreferences.updatedOn !== undefined &&
        (typeof state.trainingPreferences.updatedOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(state.trainingPreferences.updatedOn)))))
    throw new Error("The backup has invalid training preferences.");
  return reconcileWorkoutXp(state);
}

function validateData(value: unknown): BackupData {
  if (!isRecord(value)) throw new Error("Invalid backup document.");
  if (typeof value.scope !== "string" || !/^(guest|[a-zA-Z0-9_-]{8,128})$/.test(value.scope))
    throw new Error("The backup profile scope is invalid.");
  if (typeof value.photosIncluded !== "boolean") throw new Error("The backup photo setting is invalid.");
  if (!validateMirrorRows(value.mirrorRows)) {
    const index = Array.isArray(value.mirrorRows) ? value.mirrorRows.findIndex(row => !validateMirrorRows([row])) : -1;
    throw new Error(index >= 0 ? `Progress Mirror entry ${index + 1} is invalid.` : "Progress Mirror has an invalid list or duplicate IDs.");
  }
  checkPreferences(value.preferences);
  checkWellness("body", value.body);
  checkWellness("nutrition", value.nutrition);
  const studio = value.studio === null ? null : studioDocument(value.studio);
  const appState = safeAppState(value.appState);
  for (const [section, key] of [[value.body, "measures"], [value.nutrition, "entries"]] as const) {
    if (isRecord(section) && Array.isArray(section[key])) {
      const ids = section[key].map((row: { id?: unknown }) => row?.id).filter((id: unknown): id is string => typeof id === "string");
      if (new Set(ids).size !== ids.length) throw new Error("The backup repeats body or nutrition record IDs.");
    }
  }
  if (studio && Array.isArray(studio.sessions)) {
    const fingerprints = studio.sessions.map(row => JSON.stringify(row));
    if (new Set(fingerprints).size !== fingerprints.length) throw new Error("The backup repeats Gym Studio sessions.");
  }
  if (value.mirrorRows.some(row => row.kind === "photo") && !value.photosIncluded)
    throw new Error("The backup photo setting is inconsistent.");
  return { ...value, appState } as BackupData;
}

export async function collectBackupData(scope: string, includePhotos: boolean): Promise<BackupData> {
  assertBackupWorkspace(scope);
  if (restorePending()) throw new Error("A restore is in progress. Try again after recovery.");
  const rawState = localStorage.getItem(workspaceKey("leveluplife.v1"));
  return validateData({
    scope,
    appState: rawState === null ? initialState : readSavedState(rawState),
    body: parseStored(keyFor("body", scope)),
    nutrition: parseStored(keyFor("nutrition", scope)),
    studio: parseStored(keyFor("studio", scope)),
    mirrorRows: await backupMirrorRows(includePhotos),
    photosIncluded: includePhotos,
    preferences: {
      mirrorOptIn: localStorage.getItem(workspaceKey("leveluplife.mirror.optin")),
      demoGender: localStorage.getItem(workspaceKey("leveluplife.demoGender")),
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
  const sessions = data.studio === null ? undefined : studioDocument(data.studio).sessions;
  return {
    workouts: data.appState.workoutHistory?.length ?? 0,
    routines: data.appState.routines?.length ?? 0,
    xpAwards: Object.keys(data.appState.hunterXpRewards ?? {}).length,
    promotions: data.appState.hunterPromotions?.length ?? 0,
    hunterCoins: coinBalance(data.appState.hunterInventory),
    hunterChests: Object.keys(data.appState.hunterInventory?.chests ?? {}).length,
    hunterCosmetics: ownedItems(data.appState.hunterInventory).size,
    hunterTitles: hunterTitleProgress(data.appState).filter(title => title.unlockedAt !== undefined).length,
    bodyEntries: isRecord(data.body) && Array.isArray(data.body.measures) ? data.body.measures.length : 0,
    nutritionEntries: isRecord(data.nutrition) && Array.isArray(data.nutrition.entries) ? data.nutrition.entries.length : 0,
    mirrorEntries: data.mirrorRows.length,
    photos: data.mirrorRows.filter(row => row.kind === "photo").length,
    studioSessions: Array.isArray(sessions) ? sessions.length : 0,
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
async function saveRecoverySnapshot(data: BackupData, id: string, original: (string | null)[]) {
  const db = await snapshotDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("snapshots", "readwrite");
      transaction.objectStore("snapshots").put({ id, createdAt: new Date().toISOString(), data, original }, data.scope);
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error("Could not save recovery snapshot."));
    });
  } finally { db.close(); }
}

async function readSnapshot(scope: string) {
  const db = await snapshotDatabase();
  try {
    return await new Promise<unknown>((resolve, reject) => {
      const transaction = db.transaction("snapshots", "readonly");
      const snapshots = transaction.objectStore("snapshots");
      const request = snapshots.get(scope);
      request.onsuccess = () => {
        if (request.result !== undefined) return resolve(request.result);
        const legacy = snapshots.get("latest");
        legacy.onsuccess = () => resolve(legacy.result);
        legacy.onerror = () => reject(legacy.error);
      };
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}

export async function loadRecoverySnapshot(scope: string) {
  assertBackupWorkspace(scope);
  const saved = await readSnapshot(scope);
  if (!isRecord(saved) || typeof saved.createdAt !== "string" || !saved.data) return null;
  const data = validateData(saved.data);
  return data.scope === scope ? { data, summary: backupSummary(data), createdAt: saved.createdAt, encrypted: false } : null;
}

function storageKeys(scope: string) {
  return [workspaceKey("leveluplife.v1"), keyFor("body", scope), keyFor("nutrition", scope), keyFor("studio", scope),
    workspaceKey("leveluplife.mirror.optin"), workspaceKey("leveluplife.demoGender")];
}

export function restorePending() {
  return localStorage.getItem(workspaceKey(PENDING_RESTORE)) !== null;
}

function restoreOriginal(keys: string[], original: (string | null)[]) {
  // Shrink entries first so rolling back a quota failure doesn't need extra space.
  const changes = keys.map((key, i) => ({ key, original: original[i], current: localStorage.getItem(key) }))
    .filter(entry => entry.current !== entry.original)
    .sort((a, b) => ((a.original?.length ?? 0) - (a.current?.length ?? 0)) -
      ((b.original?.length ?? 0) - (b.current?.length ?? 0)));
  for (const entry of changes) {
    if (entry.original === null) localStorage.removeItem(entry.key);
    else localStorage.setItem(entry.key, entry.original);
  }
}

// A second tab or a double tap must not overwrite the only pre-restore snapshot.
let localRestore = Promise.resolve();
function withRestoreLock(work: () => Promise<void>) {
  if (globalThis.navigator?.locks) return navigator.locks.request(PENDING_RESTORE, work);
  const result = localRestore.then(work);
  localRestore = result.catch(() => {});
  return result;
}

export async function recoverInterruptedRestore() {
  if (!restorePending()) return;
  await withRestoreLock(async () => {
    const marker = localStorage.getItem(workspaceKey(PENDING_RESTORE));
    if (marker === null) return;
    const pending: unknown = JSON.parse(marker);
    if (!isRecord(pending) || typeof pending.scope !== "string" || typeof pending.id !== "string")
      throw new Error("Unreadable restore marker.");
    const saved = await readSnapshot(pending.scope);
    if (!isRecord(saved) || saved.id !== pending.id) throw new Error("Missing restore snapshot.");
    const before = validateData(saved.data);
    const keys = storageKeys(before.scope);
    // v1.29–1.30 restores also wrote the guest-mode flag. Only their old
    // interrupted transactions need to roll that field back.
    if (Array.isArray(saved.original) && saved.original.length === keys.length + 1) keys.push("leveluplife.guest");
    if (before.scope !== pending.scope || !Array.isArray(saved.original) || saved.original.length !== keys.length ||
        !saved.original.every(value => value === null || typeof value === "string"))
      throw new Error("Invalid restore snapshot.");
    restoreOriginal(keys, saved.original);
    const keepPhotos = pending.photosIncluded === false;
    await replaceMirrorRows(keepPhotos ? before.mirrorRows.filter(row => row.kind !== "photo") : before.mirrorRows, keepPhotos);
    localStorage.removeItem(workspaceKey(PENDING_RESTORE));
  });
}

function writeStorage(data: BackupData) {
  const values: [string, unknown][] = [
    [workspaceKey("leveluplife.v1"), data.appState],
    [keyFor("body", data.scope), data.body],
    [keyFor("nutrition", data.scope), data.nutrition],
    [keyFor("studio", data.scope), data.studio],
  ];
  for (const [key, value] of values) value === null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value));
  for (const [key, value] of [
    [workspaceKey("leveluplife.mirror.optin"), data.preferences.mirrorOptIn],
    [workspaceKey("leveluplife.demoGender"), data.preferences.demoGender],
  ] as const) value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value);
}

export async function restoreBackup(data: BackupData, currentScope: string): Promise<void> {
  if (data.scope !== currentScope) throw new Error("Restore with the same QuestFit account or guest profile used to create this backup.");
  data = validateData(data);
  await withRestoreLock(async () => {
    if (restorePending()) throw new Error("Reopen QuestFit to finish recovering the previous restore.");
    const keys = storageKeys(currentScope);
    const original = keys.map(key => localStorage.getItem(key));
    const before = await collectBackupData(currentScope, true);
    const id = crypto.randomUUID();
    await saveRecoverySnapshot(before, id, original);
    assertBackupWorkspace(currentScope);
    if (keys.some((key, i) => localStorage.getItem(key) !== original[i]))
      throw new Error("Device data changed during preview. Retry the restore.");
    // Persist intent before touching either store. A killed WebView cannot run catch/finally.
    localStorage.setItem(workspaceKey(PENDING_RESTORE), JSON.stringify({ scope: currentScope, id, photosIncluded: data.photosIncluded }));
    let mirrorCommitted = false;
    try {
      writeStorage(data);
      await replaceMirrorRows(data.mirrorRows, !data.photosIncluded);
      mirrorCommitted = true;
      localStorage.removeItem(workspaceKey(PENDING_RESTORE));
    } catch (error) {
      try {
        restoreOriginal(keys, original);
        if (mirrorCommitted) await replaceMirrorRows(before.mirrorRows);
        localStorage.removeItem(workspaceKey(PENDING_RESTORE));
      } catch {
        throw new Error("Restore interrupted. Reopen QuestFit to recover the saved data.");
      }
      throw error;
    }
  });
}

export function hasValidSavedProfile(): boolean {
  try {
    const raw = localStorage.getItem(workspaceKey("leveluplife.v1"));
    if (!raw) return false;
    const state = safeAppState(JSON.parse(raw));
    return state.onboarded === true && isRecord(state.profile) && typeof state.profile.displayName === "string";
  } catch { return false; }
}

export function lastExportDate(): string | null {
  try { return localStorage.getItem(workspaceKey(LAST_EXPORT_KEY)); } catch { return null; }
}
export function recordExportDate() {
  localStorage.setItem(workspaceKey(LAST_EXPORT_KEY), new Date().toISOString());
}
