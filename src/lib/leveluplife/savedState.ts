import type { AppState } from "./types";
import { isXpAmount, reconcileWorkoutXp, restoreHunterXpModel, validHunterXpReward } from "./hunterXp";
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
const rows = (value: unknown) => Array.isArray(value) && value.every(record);
const strings = (value: unknown) => Array.isArray(value) && value.every(item => typeof item === "string");

// Missing fields can come from older saves. Present collections must be usable
// before a restore or a startup migration is allowed to write anything.
export function validateSavedState(value: unknown): asserts value is Partial<AppState> {
  if (!record(value) || !["onboarded", "profile", "level", "xp"].some(key => Object.hasOwn(value, key))) throw new Error("Invalid saved progress.");
  function invalid(section: string): never { throw new Error(`Invalid saved ${section}.`); }
  for (const key of ["skills", "quests", "dayRecords", "journalEntries", "hunterPromotions"]) {
    if (value[key] !== undefined && !rows(value[key])) invalid(key);
  }
  for (const key of ["stats", "hunterXpRewards", "progressionRewards", "journalNotes"]) {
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
  if (record(value.hunterXpRewards) &&
      !Object.entries(value.hunterXpRewards).every(([id, row]) => validHunterXpReward(row, id)))
    invalid("Hunter XP ledger");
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
  const schedule = value.gymSchedule;
  if (schedule != null && (!record(schedule) || (schedule.week != null && !strings(schedule.week)) ||
      (schedule.rotation != null && !strings(schedule.rotation)))) invalid("schedule");
  if (value.workoutScheduleHistory !== undefined && (!Array.isArray(value.workoutScheduleHistory) ||
      !value.workoutScheduleHistory.every(row => record(row) && typeof row.from === "string" &&
        Array.isArray(row.planned) && row.planned.every(day => typeof day === "boolean")))) invalid("schedule history");
  const plan = value.dailyPlan;
  if (plan != null && (!record(plan) || !rows(plan.missions) || (plan.whyThisPlan != null && !strings(plan.whyThisPlan)))) invalid("coaching plan");
  const active = value.activeSession;
  if (active != null) {
    if (!record(active) || !Array.isArray(active.order) || !strings(active.order) || !strings(active.completed) ||
        !strings(active.skipped) || !record(active.session) || !Number.isSafeInteger(active.cursor) ||
        Number(active.cursor) < 0 || Number(active.cursor) >= active.order.length) invalid("active session");
    const moves = [active.session.warmup, active.session.main, active.session.cooldown];
    if (!moves.every(Array.isArray)) invalid("active session");
    const order = active.order;
    const sequence = moves.flat();
    if (sequence.length !== order.length || sequence.some((move, i) => !record(move) ||
        move.id !== order[i] || typeof move.reps !== "string")) invalid("active session exercises");
  }
}

export function readSavedState(raw: string): AppState {
  const parsed: unknown = JSON.parse(raw);
  validateSavedState(parsed);
  return reconcileWorkoutXp({
    ...initialState,
    ...parsed,
    hunterXpModel: restoreHunterXpModel(parsed),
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
  });
}
