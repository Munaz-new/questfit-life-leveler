import { appendHunterPromotions, legacyXpCurve, xpCurve } from "./hunterRanks";
import type { AppState } from "./types";

export type HunterXpReward = NonNullable<AppState["hunterXpRewards"]>[string];

export function restoreHunterXpModel(saved: Partial<AppState>): NonNullable<AppState["hunterXpModel"]> {
  return saved.hunterXpModel ?? "legacy-current";
}

export function playerXpRequirement(state: Pick<AppState, "level" | "hunterXpModel">): number {
  return state.hunterXpModel === "legacy-current" ? legacyXpCurve(state.level) : xpCurve(state.level);
}

export function advancePlayerXp(state: Pick<AppState, "level" | "xp" | "hunterXpModel">, gain: number) {
  let xp = state.xp + gain;
  let level = state.level;
  let requirement = playerXpRequirement(state);
  let hunterXpModel = state.hunterXpModel;
  while (xp >= requirement) {
    xp -= requirement;
    level += 1;
    hunterXpModel = "ascension" as const;
    requirement = xpCurve(level);
  }
  return { xp, level, hunterXpModel };
}

export function workoutXpRemaining(state: Pick<AppState, "workoutHistory" | "hunterXpRewards">, date: string): number {
  const guided = state.workoutHistory.filter(session => session.date === date)
    .reduce((sum, session) => sum + session.xpEarned, 0);
  const studio = Object.values(state.hunterXpRewards ?? {})
    .filter(reward => reward.source === "studio" && reward.date === date)
    .reduce((sum, reward) => sum + reward.amount, 0);
  return Math.max(0, 160 - guided - studio);
}

export function studioXpAmount(exerciseCount: number, remaining: number): number {
  return Math.max(0, Math.min(80, exerciseCount * 10, remaining));
}

export function awardHunterXp(state: AppState, reward: HunterXpReward, earnedAt: string): AppState {
  if (Object.hasOwn(state.hunterXpRewards ?? {}, reward.id)) return state;
  const next = { ...state, ...advancePlayerXp(state, reward.amount), hunterXpRewards: {
    ...state.hunterXpRewards, [reward.id]: reward,
  } };
  const existing = state.hunterPromotions ?? [];
  const promotions = appendHunterPromotions(existing, state.level, next.level, earnedAt);
  return promotions === existing ? next : { ...next, hunterPromotions: promotions };
}
