import { assignedGateWeek, gateCalendarDay, gateObjectives, gateRewardId, type GateCategory } from "./hunterGate";
import { specialQuestXpEntries } from "./hunterXp";
import type { AppState } from "./types";

export const hunterTitleMilestones = [
  { id: "gate-walker", name: "Gate Walker", category: "all", count: 1 },
  { id: "shadow-vanguard", name: "Shadow Vanguard", category: "s", count: 5 },
  { id: "elite-slayer", name: "Elite Slayer", category: "s", count: 10 },
  { id: "legendary-hunter", name: "Legendary Hunter", category: "legendary", count: 1 },
  { id: "titan-conqueror", name: "Titan Conqueror", category: "legendary", count: 5 },
  { id: "monarchs-champion", name: "Monarch’s Champion", category: "legendary", count: 10 },
  { id: "eternal-ascendant", name: "Eternal Ascendant", category: "all", count: 100 },
  { id: "beyond-the-gate", name: "Beyond the Gate", category: "legendary", count: 50 },
] as const;
export type HunterTitleId = (typeof hunterTitleMilestones)[number]["id"];
type LegacyClear = { category: GateCategory; activityIds: string[]; completedAt: number };
export interface HunterTitles {
  legacyClears: Record<string, LegacyClear>;
  equipped?: HunterTitleId;
}

type TitleProgressState = Pick<Partial<AppState>, "hunterXpRewards" | "hunterTitles">;

export function hunterTitleProgress(state: TitleProgressState) {
  const clears = new Map<string, { category: GateCategory; completedAt: number }>();
  for (const [id, clear] of Object.entries(state.hunterTitles?.legacyClears ?? {})) clears.set(id, clear);
  for (const reward of specialQuestXpEntries(state.hunterXpRewards)) {
    clears.set(reward.id, { category: reward.category, completedAt: Date.parse(reward.earnedAt) });
  }
  const ordered = [...clears.entries()].sort(([a, first], [b, second]) =>
    first.completedAt - second.completedAt || a.localeCompare(b));
  return hunterTitleMilestones.map(milestone => {
    const eligible = ordered.filter(([, clear]) => milestone.category === "all" || clear.category === milestone.category);
    const unlock = eligible[milestone.count - 1]?.[1];
    return { ...milestone, progress: eligible.length, unlockedAt: unlock?.completedAt };
  });
}

export function equippedHunterTitle(state: TitleProgressState) {
  const equipped = state.hunterTitles?.equipped;
  return equipped ? hunterTitleMilestones.find(title => title.id === equipped) : undefined;
}

export function toggleHunterTitle(state: TitleProgressState, id: string): HunterTitles | undefined {
  const title = hunterTitleProgress(state).find(item => item.id === id && item.unlockedAt !== undefined);
  if (!title) return state.hunterTitles;
  const previous = state.hunterTitles ?? { legacyClears: {} };
  return { ...previous, equipped: previous.equipped === title.id ? undefined : title.id };
}

function completedWorkoutIds(state: Partial<AppState>) {
  return new Set((state.workoutHistory ?? []).filter(row =>
    row.partial === false && row.completedMoves > 0 && row.activityId).map(row => row.activityId));
}

// Some Stage A profiles still have completed offers in the retained schedule.
// Preserve only clear records backed by the original timestamp and workouts.
export function rememberLegacyGateClears(state: AppState): AppState {
  const previous = state.hunterTitles;
  const offers = state.hunterGate?.weeks.flatMap(week => week.offers)
    .filter(offer => offer.status === "completed" && !Object.hasOwn(state.hunterXpRewards ?? {}, gateRewardId(offer)) &&
      !Object.hasOwn(previous?.legacyClears ?? {}, gateRewardId(offer)));
  if (!offers?.length) return state;
  const workoutIds = completedWorkoutIds(state);
  const legacyClears = { ...previous?.legacyClears };
  for (const offer of offers) {
    if (!offer.stages.every(stage => workoutIds.has(stage.activityId))) continue;
    legacyClears[gateRewardId(offer)] = {
      category: offer.category, activityIds: offer.stages.map(stage => stage.activityId),
      completedAt: offer.stages.at(-1)!.completedAt,
    };
  }
  return Object.keys(legacyClears).length === Object.keys(previous?.legacyClears ?? {}).length ? state :
    { ...state, hunterTitles: { ...previous, legacyClears } };
}

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export function validHunterTitles(value: unknown, state: Partial<AppState>) {
  if (value === undefined) return true;
  if (!record(value) || !record(value.legacyClears)) return false;
  const workoutIds = completedWorkoutIds(state);
  const used = new Set(specialQuestXpEntries(state.hunterXpRewards).flatMap(reward => reward.activityIds));
  for (const [id, clear] of Object.entries(value.legacyClears)) {
    const week = assignedGateWeek(id);
    if (week === undefined || !state.hunterGate || Object.hasOwn(state.hunterXpRewards ?? {}, id) ||
        !record(clear) || (clear.category !== "s" && clear.category !== "legendary") ||
        typeof clear.completedAt !== "number" || !Number.isSafeInteger(clear.completedAt) || clear.completedAt > 8.64e15 ||
        clear.completedAt < 0 || !Array.isArray(clear.activityIds) ||
        clear.activityIds.length !== gateObjectives({ category: clear.category }).length) return false;
    const day = gateCalendarDay(state.hunterGate, clear.completedAt) - week / 86_400_000;
    if (day < 0 || day > 9) return false;
    const offer = state.hunterGate.weeks.flatMap(week => week.offers).find(candidate => gateRewardId(candidate) === id);
    if (offer && (offer.status !== "completed" || offer.category !== clear.category ||
        offer.stages.at(-1)?.completedAt !== clear.completedAt ||
        !offer.stages.every((stage, index) => stage.activityId === (clear.activityIds as unknown[])[index]))) return false;
    for (const id of clear.activityIds) {
      if (typeof id !== "string" || !workoutIds.has(id) || used.has(id)) return false;
      used.add(id);
    }
  }
  return value.equipped === undefined || hunterTitleProgress({ ...state, hunterTitles: value as unknown as HunterTitles })
    .some(title => title.id === value.equipped && title.unlockedAt !== undefined);
}
