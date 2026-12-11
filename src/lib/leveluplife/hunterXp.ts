import { assignedGateWeek, gateObjectives, gateRewardDefinitions, gateWeekAt, type GateCategory, type HunterGate } from "./hunterGate";
import { validWorkoutDay } from "./workoutActivity";
import { appendHunterPromotions, legacyXpCurve, xpCurve } from "./hunterRanks";
import type { AppState, SummaryState } from "./types";

type XpEntry = { id: string; date: string; label: string; amount: number };
export type SpecialQuestXp = XpEntry & {
  source: "special-quest";
  category: GateCategory;
  activityIds: string[];
  earnedAt: string;
  levelBefore: number;
  levelAfter: number;
  /** Only rewards actually granted under Stage C carry this marker. */
  inventoryVersion?: 1;
};
export type HunterXpReward = SpecialQuestXp | (XpEntry & { source: "workout" | "studio" | "mission" | "quest" });
export const SPECIAL_XP_WEEKLY_LIMIT = 1000;
type WorkoutXpState = Pick<AppState, "workoutHistory" | "hunterXpRewards">;

export const WORKOUT_XP_LIMIT = 160;
export const UNCERTAIN_WORKOUT_XP = "An earlier workout has no reliable XP amount for this day. New workouts still count in your history. Workout XP is on hold for this day to protect the 160 XP limit.";

export function isXpAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function validHunterXpReward(value: unknown, id: string): value is HunterXpReward {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const reward = value as Partial<HunterXpReward>;
  if (typeof id !== "string" || !id || reward.id !== id || !isXpAmount(reward.amount) ||
      typeof reward.date !== "string" || typeof reward.label !== "string") return false;
  if (reward.source !== "special-quest") return !id.startsWith("gate-reward:") &&
    (reward.source === "workout" || reward.source === "studio" || reward.source === "mission" || reward.source === "quest");
  const category = reward.category;
  return (reward.inventoryVersion === undefined || reward.inventoryVersion === 1) && assignedGateWeek(id) !== undefined && (category === "s" || category === "legendary") &&
    reward.amount === gateRewardDefinitions[category].hunterXp && validWorkoutDay(reward.date) &&
    typeof reward.earnedAt === "string" && Number.isFinite(Date.parse(reward.earnedAt)) &&
    isXpAmount(reward.levelBefore) && reward.levelBefore >= 1 && isXpAmount(reward.levelAfter) && reward.levelAfter >= reward.levelBefore &&
    Array.isArray(reward.activityIds) && reward.activityIds.length === gateObjectives({ category }).length &&
    reward.activityIds.every(activityId => typeof activityId === "string" && activityId.length > 0) &&
    new Set(reward.activityIds).size === reward.activityIds.length;
}

export function specialQuestXpEntries(rewards: AppState["hunterXpRewards"]): SpecialQuestXp[] {
  return Object.values(rewards ?? {}).filter((reward): reward is SpecialQuestXp => reward.source === "special-quest");
}

export function weeklySpecialXp(rewards: AppState["hunterXpRewards"], gate: HunterGate | undefined, now: number) {
  if (!gate || !now) return 0;
  const week = gateWeekAt(now, gate.timeZone);
  return specialQuestXpEntries(rewards).filter(reward => assignedGateWeek(reward.id) === week)
    .reduce((total, reward) => total + reward.amount, 0);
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
  let earned = 0;
  let uncertain = false;
  const rewards = state.hunterXpRewards ?? {};
  for (const reward of Object.values(rewards)) {
    if (reward.date !== date || (reward.source !== "workout" && reward.source !== "studio")) continue;
    if (isXpAmount(reward.amount)) earned = Math.min(Number.MAX_SAFE_INTEGER, earned + reward.amount);
    else uncertain = true;
  }
  for (const workout of state.workoutHistory) {
    if (workout.date !== date) continue;
    const ledgerAmount = matchingWorkoutAward(workout, rewards);
    if (isXpAmount(workout.xpEarned)) {
      // Count a matching award once. If amounts disagree, reserve the higher one.
      earned = Math.min(Number.MAX_SAFE_INTEGER, earned + Math.max(0, workout.xpEarned - (ledgerAmount ?? 0)));
    } else if (ledgerAmount === undefined) {
      uncertain = true;
    }
  }
  return { earned, remaining: uncertain ? 0 : Math.max(0, WORKOUT_XP_LIMIT - earned), uncertain };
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
  if (reward.source === "special-quest") {
    const existing = specialQuestXpEntries(state.hunterXpRewards);
    const week = assignedGateWeek(reward.id);
    const thisWeek = existing.filter(entry => assignedGateWeek(entry.id) === week);
    if (thisWeek.length >= 2 || thisWeek.reduce((total, entry) => total + entry.amount, reward.amount) > SPECIAL_XP_WEEKLY_LIMIT ||
        existing.some(entry => entry.activityIds.some(id => reward.activityIds.includes(id)))) return state;
  }
  const gained = advancePlayerXp(state, reward.amount);
  if (!gained) return state;
  const next = { ...state, level: gained.level, xp: gained.xp, hunterXpModel: gained.hunterXpModel, hunterXpRewards: {
    ...state.hunterXpRewards, [reward.id]: reward,
  } };
  const existing = state.hunterPromotions ?? [];
  const promotions = appendHunterPromotions(existing, state.level, next.level, earnedAt);
  return promotions === existing ? next : { ...next, hunterPromotions: promotions };
}
