import { grantGateInventory } from "./hunterInventory";
import { assignedGateWeek, gateCalendarDay, gateObjectives, gateRewardDefinitions, gateRewardId, type GateObjective, type GateOffer, type HunterGate } from "./hunterGate";
import { advancePlayerXp, awardHunterXp, isXpAmount, SPECIAL_XP_WEEKLY_LIMIT, specialQuestXpEntries, type SpecialQuestXp } from "./hunterXp";
import { creditProgress, hasReward, type ProgressionReward, type SkillId } from "./progression";
import type { AppState, Stats, SummaryState } from "./types";

const activityAttributes = ["strength", "stamina", "recovery", "flexibility"] as const;
const activitySkills = ["posture", "endurance", "flex"] as const;

function distribute<T extends string>(keys: readonly T[], total: number): Partial<Record<T, number>> {
  const each = Math.floor(total / keys.length);
  return Object.fromEntries(keys.map((key, index) => [key, each + Number(index < total % keys.length)])) as Partial<Record<T, number>>;
}

function earnedAttributes(evidence: ProgressionReward | undefined) {
  return activityAttributes.filter(key => (evidence?.points?.[key] ?? 0) > 0 && isXpAmount(evidence?.points?.[key]));
}

function satisfiesObjective(kind: GateObjective, attributes: ReturnType<typeof earnedAttributes>) {
  switch (kind) {
    case "strength": return attributes.includes("strength");
    case "endurance": return attributes.includes("stamina");
    case "recovery": return attributes.includes("recovery") || attributes.includes("flexibility");
    case "adaptive": return attributes.length > 0;
  }
}

export function qualifiesGateStage(gate: HunterGate | undefined, offerId: string, evidence: ProgressionReward | undefined) {
  const offer = gate?.weeks.flatMap(week => week.offers).find(candidate => candidate.id === offerId);
  const objective = offer && gateObjectives(offer)[offer.stages.length];
  return Boolean(objective && satisfiesObjective(objective.kind, earnedAttributes(evidence)));
}

function breakdown(state: Partial<AppState>, award: SpecialQuestXp, workouts: ReadonlyMap<string, SummaryState>) {
  const objectives = gateObjectives(award);
  const attributes = new Set<keyof Stats>();
  const skills = new Set<SkillId>();
  for (const [index, activityId] of award.activityIds.entries()) {
    const workout = workouts.get(activityId);
    const evidence = state.progressionRewards?.[activityId];
    if (!workout || workout.partial !== false || !workout.completedMoves || evidence?.id !== activityId ||
        evidence.activityId !== activityId || evidence.date !== workout.date ||
        (index === objectives.length - 1 && workout.date !== award.date)) return;
    const relevant = earnedAttributes(evidence);
    if (!satisfiesObjective(objectives[index].kind, relevant)) return;
    for (const key of relevant) attributes.add(key);
    const matchedSkills = activitySkills.filter(key => (evidence.skillXp?.[key] ?? 0) > 0 && isXpAmount(evidence.skillXp?.[key]));
    for (const key of matchedSkills) skills.add(key);
    // Strength work and completed sessions without a narrower skill support Discipline Passive.
    if (relevant.includes("strength") || !matchedSkills.length) skills.add("discipline");
  }
  const budget = gateRewardDefinitions[award.category];
  return { points: distribute([...attributes], budget.attributePoints), skillXp: distribute([...skills], budget.skillXp) };
}

function workoutsById(history: AppState["workoutHistory"] | null | undefined) {
  return new Map((history ?? []).flatMap(row => row.activityId ? [[row.activityId, row] as const] : []));
}

function applyGateClearReward(state: AppState, gate: HunterGate, offer: GateOffer, levelBefore: number,
  date: string, earnedAt: string, rolls: Readonly<{ rarity: number; item: number }>): AppState {
  const id = gateRewardId(offer);
  if (hasReward(state, id) || Object.hasOwn(state.hunterXpRewards ?? {}, id)) return state;
  const amount = gateRewardDefinitions[offer.category].hunterXp;
  const advanced = advancePlayerXp(state, amount);
  if (!advanced) return state;
  const award: SpecialQuestXp = { id, date, label: offer.name, source: "special-quest", category: offer.category, amount,
    activityIds: offer.stages.map(stage => stage.activityId), earnedAt, levelBefore, levelAfter: advanced.level, inventoryVersion: 1 };
  const shares = breakdown(state, award, workoutsById(state.workoutHistory));
  if (!shares) return state;
  for (const [key, gain] of Object.entries(shares.points)) {
    const value = state.stats[key as keyof Stats];
    if (!isXpAmount(value) || !isXpAmount(value + gain)) return state;
  }
  for (const [skillId, gain] of Object.entries(shares.skillXp)) {
    const [skill, ...duplicate] = state.skills.filter(candidate => candidate.id === skillId);
    if (!skill || duplicate.length || !isXpAmount(skill.level) || skill.level < 1 || !isXpAmount(skill.xp) ||
        !isXpAmount(skill.xp + gain)) return state;
  }
  const hunterInventory = grantGateInventory(state.hunterInventory, award, rolls);
  if (!hunterInventory) return state;
  const progressed = awardHunterXp(state, award, earnedAt);
  if (progressed === state) return state;
  return creditProgress({ ...progressed, hunterGate: gate, hunterInventory }, { id, activityId: award.activityIds.at(-1)!, date, label: award.label, ...shares });
}

export function creditClearedGate(state: AppState, gate: HunterGate, activityId: string, levelBefore: number,
  date: string, earnedAt: string, rolls: Readonly<{ rarity: number; item: number }>): AppState {
  const offer = gate.weeks.flatMap(week => week.offers).find(candidate => candidate.status === "completed" &&
    candidate.stages.at(-1)?.activityId === activityId);
  // Intermediate stages still save in the ordinary workout transaction.
  if (!offer) return { ...state, hunterGate: gate };
  const previous = state.hunterGate?.weeks.flatMap(week => week.offers).find(candidate => candidate.id === offer.id);
  if (previous?.status !== "accepted" || offer.stages.length !== previous.stages.length + 1 ||
      offer.stages.at(-1)?.completedAt !== Date.parse(earnedAt)) return state;
  return applyGateClearReward(state, gate, offer, levelBefore, date, earnedAt, rolls);
}

/** Repair completed Gate offers whose rewards failed to save, only when valid stage evidence exists and no award was credited yet. */
export function repairMissingGateRewards(state: AppState, rolls: Readonly<{ rarity: number; item: number }>): AppState {
  const gate = state.hunterGate;
  if (!gate) return state;
  const workouts = workoutsById(state.workoutHistory);
  let next = state;
  for (const offer of gate.weeks.flatMap(week => week.offers)) {
    if (offer.status !== "completed" || offer.stages.length !== gateObjectives(offer).length) continue;
    const id = gateRewardId(offer);
    if (Object.hasOwn(next.hunterXpRewards ?? {}, id) || Object.hasOwn(next.progressionRewards ?? {}, id) ||
        Object.hasOwn(next.hunterTitles?.legacyClears ?? {}, id)) continue;
    const finalStage = offer.stages.at(-1);
    const finalWorkout = finalStage ? workouts.get(finalStage.activityId) : undefined;
    if (!finalStage || !finalWorkout) continue;
    const earnedAt = new Date(finalStage.completedAt).toISOString();
    const repaired = applyGateClearReward(next, gate, offer, next.level, finalWorkout.date, earnedAt, rolls);
    if (repaired !== next) next = repaired;
  }
  return next;
}

function sameShares(expected: object, saved: unknown) {
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return false;
  const entries = Object.entries(expected);
  return Object.keys(saved).length === entries.length && entries.every(([key, amount]) =>
    Object.hasOwn(saved, key) && (saved as Record<string, unknown>)[key] === amount);
}

export function validGateRewardHistory(state: Partial<AppState>) {
  const progress = state.progressionRewards ?? {};
  const special = specialQuestXpEntries(state.hunterXpRewards);
  const receiptIds = new Set(special.map(reward => reward.id));
  if (Object.keys(progress).some(id => id.startsWith("gate-reward:") && !receiptIds.has(id))) return false;
  if (!special.length) return true;
  if (!state.hunterGate) return false;
  const offers = state.hunterGate.weeks.flatMap(week => week.offers);
  const weekly = new Map<number, number>();
  const used = new Set<string>();
  const workouts = workoutsById(state.workoutHistory);

  for (const reward of special) {
    const week = assignedGateWeek(reward.id)!;
    const total = (weekly.get(week) ?? 0) + reward.amount;
    const assignedDay = gateCalendarDay(state.hunterGate, Date.parse(reward.earnedAt)) - week / 86_400_000;
    if (assignedDay < 0 || assignedDay > 9) return false;
    // The two stable IDs per week also constrain the number of receipts.
    if (total > SPECIAL_XP_WEEKLY_LIMIT || reward.activityIds.some(id => used.has(id))) return false;
    weekly.set(week, total);
    for (const id of reward.activityIds) used.add(id);
    const offer = offers.find(candidate => gateRewardId(candidate) === reward.id);
    if (offer && (offer.status !== "completed" || offer.category !== reward.category || offer.name !== reward.label ||
        offer.stages.length !== reward.activityIds.length ||
        offer.stages.some((stage, index) => stage.activityId !== reward.activityIds[index]) ||
        offer.stages.at(-1)?.completedAt !== Date.parse(reward.earnedAt))) return false;
    const expected = breakdown(state, reward, workouts);
    const receipt = progress[reward.id] as ProgressionReward | undefined;
    if (!expected || !receipt || receipt.id !== reward.id || receipt.activityId !== reward.activityIds.at(-1) ||
        receipt.date !== reward.date || receipt.label !== reward.label ||
        !sameShares(expected.points, receipt.points) || !sameShares(expected.skillXp, receipt.skillXp)) return false;
  }
  return true;
}

export function clearedGateForWorkout(state: AppState, activityId: string | undefined) {
  if (!activityId) return;
  return specialQuestXpEntries(state.hunterXpRewards).find(reward => reward.activityIds.at(-1) === activityId);
}


export function gateCompletionPromotions(state: AppState, reward: SpecialQuestXp) {
  return (state.hunterPromotions ?? []).filter(record =>
    record.date === reward.earnedAt && record.level > reward.levelBefore && record.level <= reward.levelAfter);
}
