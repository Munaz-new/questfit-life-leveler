import { rememberLegacyGateClears, validHunterTitles } from "./hunterTitles";
import { validHunterInventory } from "./hunterInventory";
import { validGateRewardHistory } from "./hunterGateRewards";
import { validGateWorkout, validHunterGate } from "./hunterGate";
import { validBossSessionBinding, validHunterBossProgress } from "./hunterBoss";
import type { AppState } from "./types";
import { isXpAmount, reconcileWorkoutXp, restoreHunterXpModel, validHunterXpReward } from "./hunterXp";
import { normalizeVoiceCoachPrefs } from "./visionVoiceCoach";
import { defaultSkills, defaultStats } from "./data";

export const initialState: AppState = {
  onboarded: false,
  profile: null,
  level: 1,
  xp: 0,
  hunterXpModel: "ascension",
  streak: 0,
  quests: [],
  stats: defaultStats(),
  skills: defaultSkills(),
  checkin: null,
  sittingHoursToday: 0,
  lastSessionDate: null,
  lastMoves: [],
  activeSession: null,
  lastSummary: null,
  workoutHistory: [],
  routines: [],
  favoriteExerciseIds: [],
  gymSchedule: { mode: "fixed", week: Array<string>(7).fill(""), rotation: [] },
  journalNotes: {},
  adaptiveBoost: 0,
  recentCompletion: [],
  dailyPlan: null,
  adaptiveInput: null,
  dayRecords: [],
};

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const rewards = (value: unknown): value is NonNullable<AppState["hunterXpRewards"]> =>
  record(value) && Object.entries(value).every(([id, row]) => validHunterXpReward(row, id));
const rows = (value: unknown) => Array.isArray(value) && value.every(record);
const strings = (value: unknown) => Array.isArray(value) && value.every(item => typeof item === "string");

// Missing fields can come from older saves. Present collections must be usable
// before a restore or a startup migration is allowed to write anything.
export function validateSavedState(value: unknown): asserts value is Partial<AppState> {
  if (!record(value) || !["onboarded", "profile", "level", "xp"].some(key => Object.hasOwn(value, key))) throw new Error("Invalid saved progress.");
  function invalid(section: string): never { throw new Error(`Invalid saved ${section}.`); }
  if (value.hunterGate !== undefined && !validHunterGate(value.hunterGate)) invalid("Hunter’s Gate");
  if (value.hunterBoss !== undefined && !validHunterBossProgress(value.hunterBoss)) invalid("Hunter Boss progress");
  for (const key of ["skills", "quests", "dayRecords", "journalEntries", "hunterPromotions"]) {
    if (value[key] !== undefined && !rows(value[key])) invalid(key);
  }
  for (const key of ["stats", "progressionRewards", "journalNotes"]) {
    if (value[key] !== undefined && !record(value[key])) invalid(key);
  }
  if (value.level !== undefined && (!isXpAmount(value.level) || value.level < 1)) invalid("level");
  const hasEarnedProgress = value.onboarded === true || value.profile != null || Number(value.level ?? 1) > 1 ||
    (Array.isArray(value.workoutHistory) && value.workoutHistory.length > 0) || value.lastSummary != null ||
    (record(value.hunterXpRewards) && Object.keys(value.hunterXpRewards).length > 0);
  if ((value.xp !== undefined || hasEarnedProgress) && !isXpAmount(value.xp)) invalid("XP");
  if (value.hunterXpModel !== undefined && value.hunterXpModel !== "ascension" && value.hunterXpModel !== "legacy-current")
    invalid("Hunter XP model");
  if (record(value.progressionRewards) && !Object.values(value.progressionRewards).every(row => record(row) && typeof row.date === "string"))
    invalid("progressionRewards");
  if (value.hunterXpRewards !== undefined && !rewards(value.hunterXpRewards)) invalid("Hunter XP ledger");
  const profile = value.profile;
  if (profile != null && (!record(profile) || typeof profile.displayName !== "string" ||
      (profile.equipment != null && !strings(profile.equipment)) ||
      (profile.goals != null && !strings(profile.goals)))) invalid("profile");
  if (value.onboarded === true && !profile) invalid("profile");
  if (value.lastMoves !== undefined && !strings(value.lastMoves)) invalid("recent exercises");
  if (value.favoriteExerciseIds !== undefined && !strings(value.favoriteExerciseIds)) invalid("favorites");
  if (value.routines != null && (!Array.isArray(value.routines) ||
      !value.routines.every(row => record(row) && Array.isArray(row.exercises) &&
        row.exercises.every(move => record(move) && typeof move.id === "string" && typeof move.target === "string")))) invalid("routines");
  function validWorkout(row: unknown) {
    return record(row) && typeof row.date === "string" && typeof row.protocolId === "string" &&
      (row.loggedSets == null || rows(row.loggedSets));
  }
  if (value.workoutHistory != null && (!Array.isArray(value.workoutHistory) ||
      !value.workoutHistory.every(validWorkout))) invalid("workout history");
  if (value.lastSummary != null && !validWorkout(value.lastSummary)) invalid("workout summary");
  if (!validGateRewardHistory(value)) invalid("special quest rewards");
  if (!validHunterInventory(value.hunterInventory, value.hunterXpRewards)) invalid("Hunter Inventory");
  if (!validHunterTitles(value.hunterTitles, value)) invalid("Hunter titles");
  const schedule = value.gymSchedule;
  if (schedule != null && (!record(schedule) || (schedule.week != null && !strings(schedule.week)) ||
      (schedule.rotation != null && !strings(schedule.rotation)))) invalid("schedule");
  if (value.workoutScheduleHistory !== undefined && (!Array.isArray(value.workoutScheduleHistory) ||
      !value.workoutScheduleHistory.every(row => record(row) && typeof row.from === "string" &&
        Array.isArray(row.planned) && row.planned.every(day => typeof day === "boolean")))) invalid("schedule history");
  const plan = value.dailyPlan;
  if (plan != null && (!record(plan) || !rows(plan.missions) || (plan.whyThisPlan != null && !strings(plan.whyThisPlan)))) invalid("coaching plan");
  const validateSessionObject = (session: unknown, label: string, kind: "normal" | "gate" | "boss") => {
    if (!record(session) || !Array.isArray(session.order) || !strings(session.order) || !strings(session.completed) ||
        !strings(session.skipped) || !record(session.session) || !Number.isSafeInteger(session.cursor) ||
        Number(session.cursor) < 0 || Number(session.cursor) >= session.order.length) invalid(label);
    if (kind === "gate") {
      if (!validGateWorkout(session.hunterGate)) invalid(label);
      if (session.experience !== "beginner" && session.experience !== "intermediate" && session.experience !== "advanced") invalid(label);
    } else if (kind === "boss") {
      if (!validBossSessionBinding(session.bossBattle)) invalid(label);
      if (session.experience !== "beginner" && session.experience !== "intermediate" && session.experience !== "advanced") invalid(label);
    } else if (session.hunterGate !== undefined && !validGateWorkout(session.hunterGate)) {
      invalid("Gate workout binding");
    }
    const moves = [session.session.warmup, session.session.main, session.session.cooldown];
    if (!moves.every(Array.isArray)) invalid(label);
    const order = session.order;
    const sequence = moves.flat();
    if (sequence.length !== order.length || sequence.some((move, i) => !record(move) ||
        move.id !== order[i] || typeof move.reps !== "string")) invalid(`${label} exercises`);
  };
  if (value.activeSession != null) validateSessionObject(value.activeSession, "active session", "normal");
  if (value.hunterSession != null) validateSessionObject(value.hunterSession, "Hunter session", "gate");
  if (value.bossSession != null) validateSessionObject(value.bossSession, "Boss battle session", "boss");
  if (value.pausedBossSessions !== undefined) {
    if (!record(value.pausedBossSessions)) invalid("Paused Boss sessions");
    for (const [bossId, entry] of Object.entries(value.pausedBossSessions)) {
      if (entry === undefined) continue;
      validateSessionObject(entry, `Paused Boss session (${bossId})`, "boss");
    }
  }
  if (value.hunterInstructor !== undefined && value.hunterInstructor !== "anime" && value.hunterInstructor !== "human")
    invalid("Hunter instructor");
}

export function readSavedState(raw: string): AppState {
  const parsed: unknown = JSON.parse(raw);
  validateSavedState(parsed);
  return rememberLegacyGateClears(reconcileWorkoutXp({
    ...initialState,
    ...parsed,
    hunterXpModel: restoreHunterXpModel(parsed),
    voiceCoach: parsed.voiceCoach ? normalizeVoiceCoachPrefs(parsed.voiceCoach) : undefined,
    stats: { ...initialState.stats, ...parsed.stats },
    profile: parsed.profile ? {
      ...parsed.profile, equipment: parsed.profile.equipment ?? [], goals: parsed.profile.goals ?? [],
    } : null,
    gymSchedule: {
      ...initialState.gymSchedule, ...parsed.gymSchedule,
      week: parsed.gymSchedule?.week ?? initialState.gymSchedule.week,
      rotation: parsed.gymSchedule?.rotation ?? [],
    },
    dailyPlan: parsed.dailyPlan ? { ...parsed.dailyPlan, whyThisPlan: parsed.dailyPlan.whyThisPlan ?? [] } : null,
    routines: parsed.routines ?? [],
    workoutHistory: parsed.workoutHistory ?? (parsed.lastSummary ? [parsed.lastSummary] : []),
  }));
}
