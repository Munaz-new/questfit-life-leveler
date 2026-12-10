import { appendHunterPromotions, legacyXpCurve, xpCurve } from "./hunterRanks";
import type { AppState, SummaryState } from "./types";

export type HunterXpReward = NonNullable<AppState["hunterXpRewards"]>[string];
type WorkoutXpState = Pick<AppState, "workoutHistory" | "hunterXpRewards">;

const WORKOUT_XP_LIMIT = 160;
export const UNCERTAIN_WORKOUT_XP = "An earlier workout has no reliable XP amount for this day. New workouts still count in your history. Workout XP is on hold for this day to protect the 160 XP limit.";

export function isXpAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function validHunterXpReward(value: unknown, id: string): value is HunterXpReward {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const reward = value as Partial<HunterXpReward>;
  return typeof id === "string" && id.length > 0 && reward.id === id && isXpAmount(reward.amount) &&
    typeof reward.date === "string" && typeof reward.label === "string" &&
    (reward.source === "workout" || reward.source === "studio" || reward.source === "mission" || reward.source === "quest");
}

export function restoreHunterXpModel(saved: Partial<AppState>): NonNullable<AppState["hunterXpModel"]> {
  return saved.hunterXpModel ?? "legacy-current";
}

export function playerXpRequirement(state: Pick<AppState, "level" | "hunterXpModel">): number {
  return state.hunterXpModel === "legacy-current" ? legacyXpCurve(state.level) : xpCurve(state.level);
}

export function advancePlayerXp(state: Pick<AppState, "level" | "xp" | "hunterXpModel">, gain: number) {
  if (!isXpAmount(state.xp) || !isXpAmount(gain) || !Number.isSafeInteger(state.level) || state.level < 1) return null;
  let xp = state.xp + gain;
  let level = state.level;
  let requirement = playerXpRequirement(state);
  let hunterXpModel = state.hunterXpModel;
  if (!isXpAmount(xp) || !Number.isFinite(requirement) || requirement <= 0) return null;
  // A withheld award must leave even an old, unnormalized balance alone.
  if (gain === 0) return { xp, level, hunterXpModel };

  while (xp >= requirement) {
    xp -= requirement;
    level += 1;
    hunterXpModel = "ascension";
    requirement = xpCurve(level);
    // Once the curve is flat, handle even very large balances in constant time.
    if (requirement === xpCurve(level + 1)) {
      level += Math.floor(xp / requirement);
      xp %= requirement;
      break;
    }
  }
  return Number.isSafeInteger(level) ? { xp, level, hunterXpModel } : null;
}

function matchingWorkoutAward(workout: SummaryState, rewards: AppState["hunterXpRewards"]) {
  if (!rewards || !workout.activityId || !Object.hasOwn(rewards, workout.activityId)) return undefined;
  const reward = rewards[workout.activityId];
  return reward?.id === workout.activityId && reward.source === "workout" && reward.date === workout.date &&
    isXpAmount(reward.amount) ? reward.amount : undefined;
}

export function reconcileWorkoutXp<T extends Partial<WorkoutXpState & Pick<AppState, "lastSummary">>>(state: T): T {
  function reconcile(workout: SummaryState): SummaryState {
    if (isXpAmount(workout.xpEarned)) return workout;
    const { xpEarned: _unverified, ...record } = workout;
    const amount = matchingWorkoutAward(workout, state.hunterXpRewards);
    return amount === undefined ? record : { ...record, xpEarned: amount };
  }

  return {
    ...state,
    ...(state.workoutHistory && { workoutHistory: state.workoutHistory.map(reconcile) }),
    ...(state.lastSummary && { lastSummary: reconcile(state.lastSummary) }),
  };
}

export function workoutXpAllowance(state: WorkoutXpState, date: string) {
  let remaining = WORKOUT_XP_LIMIT;
  let uncertain = false;
  const rewards = state.hunterXpRewards ?? {};
  for (const reward of Object.values(rewards)) {
    if (reward.date !== date || (reward.source !== "workout" && reward.source !== "studio")) continue;
    if (isXpAmount(reward.amount)) remaining = Math.max(0, remaining - reward.amount);
    else uncertain = true;
  }
  for (const workout of state.workoutHistory) {
    if (workout.date !== date) continue;
    const ledgerAmount = matchingWorkoutAward(workout, rewards);
    if (isXpAmount(workout.xpEarned)) {
      // Count a matching award once. If amounts disagree, reserve the higher one.
      remaining = Math.max(0, remaining - Math.max(0, workout.xpEarned - (ledgerAmount ?? 0)));
    } else if (ledgerAmount === undefined) {
      uncertain = true;
    }
  }
  return { remaining: uncertain ? 0 : remaining, uncertain };
}

export function workoutXpRemaining(state: WorkoutXpState, date: string): number {
  return workoutXpAllowance(state, date).remaining;
}

export function studioXpAmount(exerciseCount: number, remaining: number): number {
  if (!isXpAmount(exerciseCount) || !isXpAmount(remaining)) return 0;
  return Math.min(80, exerciseCount * 10, remaining);
}

export function awardHunterXp(state: AppState, reward: HunterXpReward, earnedAt: string): AppState {
  if (!validHunterXpReward(reward, reward.id) || Object.hasOwn(state.hunterXpRewards ?? {}, reward.id)) return state;
  if (reward.source === "workout" && state.workoutHistory.some(row => row.activityId === reward.id)) return state;
  if ((reward.source === "workout" || reward.source === "studio") &&
      reward.amount > workoutXpRemaining(state, reward.date)) return state;
  const gained = advancePlayerXp(state, reward.amount);
  if (!gained) return state;
  const next = { ...state, level: gained.level, xp: gained.xp, hunterXpModel: gained.hunterXpModel, hunterXpRewards: {
    ...state.hunterXpRewards, [reward.id]: reward,
  } };
  const existing = state.hunterPromotions ?? [];
  const promotions = appendHunterPromotions(existing, state.level, next.level, earnedAt);
  return promotions === existing ? next : { ...next, hunterPromotions: promotions };
}
