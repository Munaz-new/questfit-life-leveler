import { addDays, differenceInCalendarDays, format, parseISO, startOfWeek } from "date-fns";
import type { AppState, GymSchedule } from "./types";

export interface WorkoutSchedulePeriod {
  from: string;
  planned: boolean[];
}

type ActivityState = Pick<AppState, "workoutHistory" | "gymSchedule" | "workoutScheduleHistory">;

export function recordedDateLabel(value: string, pattern: string): string {
  const date = typeof value === "string" ? parseISO(value) : new Date(NaN);
  return Number.isFinite(date.getTime()) ? format(date, pattern) : "Date unavailable";
}

export function validWorkoutDay(value: string): boolean {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(parseISO(value).getTime());
}

export function workoutDateKey(date = new Date()): string {
  return format(date, "yyyy-MM-dd");
}

function plannedDays(schedule: GymSchedule): boolean[] {
  return schedule.mode === "fixed" ? Array.from({ length: 7 }, (_, i) => Boolean(schedule.week[i])) : [];
}

export function workoutScheduleHistory(state: ActivityState, next: GymSchedule, from: string) {
  const before = plannedDays(state.gymSchedule);
  const planned = plannedDays(next);
  if (before.length === planned.length && before.every((day, i) => day === planned[i])) {
    return state.workoutScheduleHistory;
  }
  const history = state.workoutScheduleHistory ?? [{ from: "", planned: before }];
  return [...history.filter((period) => period.from < from), { from, planned }];
}

export function getWorkoutActivity(state: ActivityState, today: string) {
  const date = parseISO(today);
  const currentPlan = plannedDays(state.gymSchedule);
  const periods = state.workoutScheduleHistory?.slice().reverse();
  const scheduled = (day: Date, key: string) => {
    const plan = periods?.find((period) => period.from <= key)?.planned ?? currentPlan;
    if (!plan.some(Boolean)) return "unscheduled";
    return plan[(day.getDay() + 6) % 7] ? "workout" : "rest";
  };

  // Keep the existing 70% completion rule and award at most one streak day per date.
  const completed = new Set(state.workoutHistory
    .filter((session) => !session.partial && session.completedMoves > 0 && session.date <= today && validWorkoutDay(session.date))
    .map((session) => session.date));
  const dates = [...completed].sort();
  const lastSessionDate = dates.at(-1) ?? null;
  let streak = 0;
  // Today's workout can still be done. Earlier missed training days break the streak.
  let day = completed.has(today) ? date : addDays(date, -1);
  for (let key = workoutDateKey(day); dates.length && key >= dates[0]; key = workoutDateKey(day)) {
    if (completed.has(key)) streak++;
    else if (scheduled(day, key) !== "rest") break;
    day = addDays(day, -1);
  }

  // Use saved schedule periods for historical rest days. Unknown past schedules
  // cannot establish a protected rest day for the longest recorded run.
  const recordedRest = (day: Date, key: string) => {
    const plan = periods?.find((period) => period.from <= key)?.planned;
    return Boolean(plan?.some(Boolean) && plan[(day.getDay() + 6) % 7] === false);
  };
  let longestStreak = 0;
  let run = 0;
  if (lastSessionDate) {
    for (let cursor = parseISO(dates[0]); workoutDateKey(cursor) <= lastSessionDate; cursor = addDays(cursor, 1)) {
      const key = workoutDateKey(cursor);
      if (completed.has(key)) {
        run++;
        longestStreak = Math.max(longestStreak, run);
      } else if (!recordedRest(cursor, key)) {
        run = 0;
      }
    }
  }
  longestStreak = Math.max(longestStreak, streak);

  const start = startOfWeek(date, { weekStartsOn: 1 });
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = addDays(start, index);
    const key = workoutDateKey(day);
    return {
      date: day,
      key,
      isToday: key === today,
      isUpcoming: key > today,
      isComplete: completed.has(key),
      schedule: scheduled(day, key),
    };
  });
  return {
    today: date,
    streak,
    longestStreak,
    lastSessionDate,
    daysSinceLastWorkout: lastSessionDate ? differenceInCalendarDays(date, parseISO(lastSessionDate)) : 99,
    days,
    workoutDays: days.filter((day) => day.isComplete).length,
    plannedDays: days.filter((day) => day.schedule === "workout").length,
    completedPlannedDays: days.filter((day) => day.schedule === "workout" && day.isComplete).length,
  };
}
