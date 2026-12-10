import { workspaceKey } from "./workspace";

// ---------- Types ----------
export type PhotoView = "front" | "side" | "back" | "closeup";

export interface ProgressPhoto {
  id: string;
  storage_path: string;
  view: PhotoView;
  taken_at: string;
  mood: number | null;
  energy: number | null;
  pain_level: number | null;
  confidence: number | null;
  note: string | null;
}

export interface BodyMeasurement {
  id: string;
  measured_at: string;
  weight: number | null;
  body_fat: number | null;
  waist: number | null;
  chest: number | null;
  arms: number | null;
  legs: number | null;
  neck: number | null;
  shoulders: number | null;
  hip: number | null;
  unit: string;
  note: string | null;
}

export interface UnlockedAchievement {
  achievement_key: string;
  unlocked_at: string;
}

export const PHOTO_VIEWS: { id: PhotoView; label: string }[] = [
  { id: "front", label: "Front View" },
  { id: "side", label: "Side View" },
  { id: "back", label: "Back View" },
  { id: "closeup", label: "Close-up" },
];

export const MEASUREMENT_FIELDS: { id: keyof BodyMeasurement; label: string; suffix: string }[] = [
  { id: "weight", label: "Weight", suffix: "kg" },
  { id: "body_fat", label: "Body Fat", suffix: "%" },
  { id: "waist", label: "Waist", suffix: "cm" },
  { id: "chest", label: "Chest", suffix: "cm" },
  { id: "arms", label: "Arms", suffix: "cm" },
  { id: "legs", label: "Legs", suffix: "cm" },
  { id: "neck", label: "Neck", suffix: "cm" },
  { id: "shoulders", label: "Shoulders", suffix: "cm" },
  { id: "hip", label: "Hip", suffix: "cm" },
];

export interface AchievementDef {
  key: string;
  title: string;
  description: string;

}

export const ACHIEVEMENTS: AchievementDef[] = [
  { key: "transformation_started", title: "Transformation Started", description: "Enabled Progress Mirror" },
  { key: "first_photo", title: "First Photo", description: "Captured your first progress photo" },
  { key: "visual_progress", title: "Visual Progress", description: "Photos on 2+ different days" },
  { key: "consistency_champion", title: "Consistency Champion", description: "Photos across 4 distinct weeks" },
  { key: "30_day_progress", title: "30-Day Progress", description: "30 days between first and latest photo" },
  { key: "100_day_journey", title: "100-Day Journey", description: "100 days of documented transformation" },
];

// ---------- Onboarding opt-in (local, pre-auth) ----------
const OPTIN_KEY = "leveluplife.mirror.optin";
export function setOnboardingOptIn(v: boolean) {
  try {
    localStorage.setItem(workspaceKey(OPTIN_KEY), v ? "1" : "0");
  } catch {}
}
export function getOnboardingOptIn(): boolean | null {
  try {
    const v = localStorage.getItem(workspaceKey(OPTIN_KEY));
    if (v === null) return null;
    return v === "1";
  } catch {
    return null;
  }
}

export type MirrorRow = { id: string; kind: "photo"; value: ProgressPhoto; image: string }
  | { id: string; kind: "measurement"; value: BodyMeasurement }
  | { id: string; kind: "achievement"; value: UnlockedAchievement };

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(workspaceKey("questfit-progress-mirror"), 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore("entries", { keyPath: "id" });
      store.createIndex("kind", "kind");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transact<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("entries", mode);
      try {
        const request = action(tx.objectStore("entries"));
        tx.oncomplete = () => resolve(request.result);
      } catch (error) {
        tx.abort();
        reject(error);
      }
      tx.onabort = () => reject(tx.error ?? new Error("Storage operation interrupted"));
    });
  } finally { db.close(); }
}

async function entries<K extends MirrorRow["kind"]>(kind: K) {
  return await transact("readonly", store => store.index("kind").getAll(kind)) as Extract<MirrorRow, { kind: K }>[];
}

export async function setMirrorEnabled(enabled: boolean) {
  if (enabled) await unlockAchievement("transformation_started");
  localStorage.setItem(workspaceKey(OPTIN_KEY), enabled ? "1" : "0");
}

export async function listPhotos() {
  return (await entries("photo")).map(row => row.value).sort((a,b) => a.taken_at.localeCompare(b.taken_at));
}

function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export async function uploadPhoto(file: File, meta: Omit<ProgressPhoto, "id" | "storage_path">) {
  if (!/^image\/(jpeg|png|webp|gif|avif)$/i.test(file.type)) throw new Error("Choose a JPEG, PNG, WebP, GIF or AVIF photo.");
  const id = crypto.randomUUID();
  const row: MirrorRow = { id, kind: "photo", value: { ...meta, id, storage_path: id }, image: await readImage(file) };
  await transact("readwrite", store => store.add(row));
}
export async function deletePhoto(photo: ProgressPhoto) {
  await transact("readwrite", store => store.delete(photo.id));
}
export async function localImage(path: string): Promise<string | null> {
  const row: MirrorRow | undefined = await transact("readonly", store => store.get(path));
  return row?.kind === "photo" ? row.image : null;
}
export async function listMeasurements() {
  return (await entries("measurement")).map(row => row.value).sort((a,b) => a.measured_at.localeCompare(b.measured_at));
}
export type MeasurementInput = Partial<Omit<BodyMeasurement, "id">>;
export async function addMeasurement(values: MeasurementInput) {
  const id = crypto.randomUUID();
  const row: MirrorRow = { id, kind: "measurement", value: {
    weight: null, body_fat: null, waist: null, chest: null, arms: null, legs: null,
    neck: null, shoulders: null, hip: null, unit: "metric", note: null,
    measured_at: new Date().toISOString(), ...values, id,
  }};
  await transact("readwrite", store => store.add(row));
}
export async function deleteMeasurement(id: string) {
  await transact("readwrite", store => store.delete(id));
}
export async function listAchievements() {
  return (await entries("achievement")).map(row => row.value);
}
export async function unlockAchievement(key: string) {
  const id = "achievement:" + key;
  await transact("readwrite", store => {
    const read = store.get(id);
    read.onsuccess = () => { if (!read.result) store.put({id, kind: "achievement", value: {achievement_key: key, unlocked_at: new Date().toISOString()}}); };
    return read;
  });
}

export async function mirrorBackup() {
  const rows = await transact("readonly", store => store.getAll());
  return JSON.stringify({ format: "questfit-mirror", version: 1, rows });
}

export async function backupMirrorRows(includePhotos: boolean): Promise<MirrorRow[]> {
  const rows = await transact("readonly", store => store.getAll()) as MirrorRow[];
  return includePhotos ? rows : rows.filter(row => row.kind !== "photo");
}

export async function replaceMirrorRows(rows: MirrorRow[], preserveExistingPhotos = false) {
  if (!validateMirrorRows(rows))
    throw new Error("Backup contains invalid or duplicate Mirror entries.");
  await transact("readwrite", store => {
    if (!preserveExistingPhotos) {
      store.clear();
      for (const row of rows) store.put(row);
      return store.count();
    }
    // Delete only replaced entries in this transaction. Device photos can be
    // large, and must survive even if another window just added one.
    const keys = store.getAllKeys();
    const photoKeys = store.index("kind").getAllKeys("photo");
    photoKeys.onsuccess = () => {
      const keep = new Set(photoKeys.result);
      for (const key of keys.result) if (!keep.has(key)) store.delete(key);
      for (const row of rows) store.put(row);
    };
    return store.count();
  });
}

export function validateMirrorRows(rows: unknown): rows is MirrorRow[] {
  return Array.isArray(rows) && rows.every(row => validRow(row)) &&
    new Set(rows.map(row => row.id)).size === rows.length;
}

function validRow(row: MirrorRow): boolean {
  if (!row || typeof row.id !== "string" || !row.value) return false;
  const date = (s: string) => typeof s === "string" && Number.isFinite(Date.parse(s));
  if (row.kind === "achievement") return row.id === "achievement:" + row.value.achievement_key &&
    ACHIEVEMENTS.some(a => a.key === row.value.achievement_key) && date(row.value.unlocked_at);
  if (!/^[a-f0-9-]{36}$/i.test(row.id) || row.id !== row.value.id ||
      !(row.value.note == null || typeof row.value.note === "string")) return false;
  if (row.kind === "measurement") return date(row.value.measured_at) && typeof row.value.unit === "string" &&
    MEASUREMENT_FIELDS.every(({id: key}) => row.value[key] == null || Number.isFinite(row.value[key]));
  return row.kind === "photo" && date(row.value.taken_at) && row.value.storage_path === row.id &&
    PHOTO_VIEWS.some(v => v.id === row.value.view) && typeof row.image === "string" &&
    /^data:image\/(jpeg|png|webp|gif|avif);base64,[A-Za-z0-9+/]+=*$/i.test(row.image) &&
    [row.value.mood,row.value.energy,row.value.pain_level,row.value.confidence].every(v => v == null || Number.isFinite(v));
}

export async function restoreMirror(file: File) {
  const data = JSON.parse(await file.text());
  if (data?.format !== "questfit-mirror" || data.version !== 1 || !Array.isArray(data.rows) || !data.rows.every(validRow))
    throw new Error("Choose a valid QuestFit Mirror backup.");
  await transact("readwrite", store => {
    for (const row of data.rows as MirrorRow[]) store.put(row);
    return store.count();
  });
}

function dayKey(iso: string) {
  return iso.slice(0, 10);
}
function weekKey(iso: string) {
  const d = new Date(iso);
  const onejan = new Date(d.getFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - onejan.getTime()) / 86_400_000 + onejan.getDay() + 1) / 7);
  return `${d.getFullYear()}-w${week}`;
}

/** Returns the set of achievement keys that *should* be unlocked from photos. */
export function evaluatePhotoAchievements(photos: ProgressPhoto[]): string[] {
  const keys: string[] = [];
  if (photos.length >= 1) keys.push("first_photo");
  const days = new Set(photos.map((p) => dayKey(p.taken_at)));
  if (days.size >= 2) keys.push("visual_progress");
  const weeks = new Set(photos.map((p) => weekKey(p.taken_at)));
  if (weeks.size >= 4) keys.push("consistency_champion");
  if (photos.length >= 2) {
    const sorted = [...photos].sort((a, b) => +new Date(a.taken_at) - +new Date(b.taken_at));
    const span = (+new Date(sorted[sorted.length - 1].taken_at) - +new Date(sorted[0].taken_at)) / 86_400_000;
    if (span >= 30) keys.push("30_day_progress");
    if (span >= 100) keys.push("100_day_journey");
  }
  return keys;
}

/** Persists any newly-earned achievements; returns keys newly unlocked. */
export async function syncAchievements(
  photos: ProgressPhoto[],
  alreadyUnlocked: Set<string>,
): Promise<string[]> {
  const target = evaluatePhotoAchievements(photos);
  const fresh = target.filter((k) => !alreadyUnlocked.has(k));
  for (const k of fresh) await unlockAchievement(k);
  return fresh;
}

export async function deleteAllMedia() {
  await transact("readwrite", store => store.clear());
}
