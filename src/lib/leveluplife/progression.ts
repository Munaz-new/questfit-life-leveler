import type { DailyMission } from "./day/types";
import type { Exercise } from "./exercises/types";
import type { AppState, SkillState, Stats } from "./types";

export type SkillId = "posture" | "endurance" | "discipline" | "flex";
type Points = Partial<Record<keyof Stats, number>>;
type SkillXp = Partial<Record<SkillId, number>>;
type ProgressState = Pick<AppState, "stats" | "skills" | "progressionRewards">;

export interface ProgressionReward {
  id: string;
  activityId: string;
  date: string;
  label: string;
  points?: Points;
  skillXp?: SkillXp;
}

export function skillXpRequired(level: number) {
  return 50 + level * 25;
}

export function advanceSkill(skill: SkillState, gain: number): SkillState {
  let level = skill.level;
  let xp = skill.xp + gain;
  while (xp >= skillXpRequired(level)) {
    xp -= skillXpRequired(level);
    level++;
  }
  return { ...skill, level, xp };
}

export function hasReward(state: ProgressState, id: string): boolean {
  return Object.hasOwn(state.progressionRewards ?? {}, id);
}

export function creditProgress<T extends ProgressState>(state: T, reward: ProgressionReward): T {
  if (hasReward(state, reward.id)) return state;
  const stats = { ...state.stats };
  for (const key of Object.keys(reward.points ?? {}) as (keyof Stats)[]) {
    stats[key] += reward.points?.[key] ?? 0;
  }
  const skills = reward.skillXp
    ? state.skills.map((skill) => {
        const gain = reward.skillXp?.[skill.id as SkillId];
        return gain ? advanceSkill(skill, gain) : skill;
      })
    : state.skills;
  return {
    ...state,
    stats,
    skills,
    progressionRewards: { ...state.progressionRewards, [reward.id]: reward },
  };
}

const habits = {
  hydration: { points: { recovery: 1, vitality: 1 } },
  sleep: { points: { recovery: 1, vitality: 1 } },
  quiet: { points: { recovery: 1 } },
  walk: { points: { stamina: 1 }, skillXp: { endurance: 8 } },
  mobility: { points: { flexibility: 1 }, skillXp: { flex: 8 } },
  posture: { points: { flexibility: 1 }, skillXp: { posture: 6 } },
  focus: { points: { focus: 1 } },
} satisfies Record<string, Pick<ProgressionReward, "points" | "skillXp">>;

export type Habit = keyof typeof habits;

export function habitReward(habit: Habit, date: string, label: string): ProgressionReward {
  const id = `habit:${date}:${habit}`;
  return { id, activityId: id, date, label, ...habits[habit] };
}

export function creditSleepProgress<T extends ProgressState>(
  state: T,
  entryId: string,
  date: string,
  hours: number,
  today: string,
): T {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    date > today ||
    !Number.isFinite(hours) ||
    hours <= 0 ||
    hours > 24
  )
    return state;
  const reward = habitReward("sleep", date, "Sleep log");
  const activityId = `sleep-log:${entryId}`;
  if (hasReward(state, activityId) || hasReward(state, reward.id)) return state;
  const claimed = creditProgress(state, { id: activityId, activityId, date, label: reward.label });
  return creditProgress(claimed, { ...reward, activityId });
}

const missionHabits: Partial<Record<string, Habit>> = {
  "m-hydrate": "hydration",
  "m-breathe": "quiet",
  "m-walk": "walk",
  "m-mobility": "mobility",
  "m-posture": "posture",
  "m-focus": "focus",
};

export const questHabits: Partial<Record<string, Habit>> = {
  hydrate: "hydration",
  breath: "quiet",
  walk: "walk",
  stretch: "mobility",
  posture: "posture",
};

function dailyMissionClaim(mission: DailyMission, date: string): ProgressionReward {
  const id = `mission:${date}:${mission.id}`;
  const habit = missionHabits[mission.id];
  return {
    id,
    activityId: habit ? habitReward(habit, date, mission.title).id : id,
    date,
    label: mission.title,
  };
}

export function creditMissionProgress<T extends ProgressState>(
  state: T,
  mission: DailyMission,
  date: string,
): T {
  const claim = dailyMissionClaim(mission, date);
  if (hasReward(state, claim.id)) return state;
  const claimed = creditProgress(state, claim);
  const habit = missionHabits[mission.id];
  return habit ? creditProgress(claimed, habitReward(habit, date, mission.title)) : claimed;
}

export function restoreProgressionClaims(state: AppState): AppState {
  const plan = state.dailyPlan;
  if (!plan) return state;
  const rewards = { ...state.progressionRewards };
  for (const mission of plan.missions.filter((mission) => mission.done)) {
    const claim = dailyMissionClaim(mission, plan.date);
    rewards[claim.id] ??= claim;
    const habit = missionHabits[mission.id];
    if (habit) {
      const { id } = habitReward(habit, plan.date, mission.title);
      // Older versions already paid these missions. Preserve their saved totals.
      rewards[id] ??= { ...claim, id };
    }
  }
  return { ...state, progressionRewards: rewards };
}

export type ProgressionExercise = Pick<Exercise, "category" | "pattern" | "area"> & Partial<Pick<Exercise, "id">>;

export interface ProgressionWorkout {
  id: string;
  date: string;
  label: string;
  exercises: ProgressionExercise[];
  scheduled?: boolean;
}

export function creditWorkoutProgress<T extends ProgressState>(
  state: T,
  workout: ProgressionWorkout,
): T {
  const { id: activityId, date, label, exercises, scheduled } = workout;
  if (!exercises.length || hasReward(state, activityId)) return state;

  const points: Points = {};
  const skillXp: SkillXp = {};
  for (const { category, pattern, area } of exercises) {
    if (category.startsWith("strength_")) points.strength = 1;
    if (pattern === "cardio") {
      points.stamina = 1;
      skillXp.endurance = 8;
    }
    if (pattern === "mobility") {
      points.flexibility = 1;
      skillXp.flex = 8;
    }
    if (category.startsWith("recovery_")) points.recovery = 1;
    if (
      category === "recovery_posture" ||
      (pattern === "mobility" && (area === "neck" || area === "wrist" || area === "thoracic"))
    ) {
      skillXp.posture = 8;
    }
  }

  let next = creditProgress(state, { id: activityId, activityId, date, label, points, skillXp });
  next = creditProgress(next, {
    id: `training-day:${date}`,
    activityId,
    date,
    label: `${label} · training day`,
    points: { discipline: 1 },
    skillXp: { discipline: 8 },
  });
  if (scheduled) {
    next = creditProgress(next, {
      id: `training-plan:${date}`,
      activityId,
      date,
      label: `${label} · planned routine`,
      points: { discipline: 1 },
      skillXp: { discipline: 8 },
    });
  }
  return next;
}
