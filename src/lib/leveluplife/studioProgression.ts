import { GYM_EXERCISES } from "./exercises/gymmaneCatalog";
import type { ProgressionWorkout } from "./progression";
import { workoutDateKey } from "./workoutActivity";

const studioExercises = new Map(GYM_EXERCISES.map((exercise) => [exercise.gymMane!.id, exercise]));

export function studioStorageKey(profile: string) {
  return `flutter.questfit-${profile}.gymmane_v1`;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : undefined;
}

function hasWork(value: unknown) {
  const set = record(value);
  return (
    set &&
    set.k !== 1 &&
    [set.r, set.rl, set.rr, set.t, set.km].some(
      (amount) => typeof amount === "number" && Number.isFinite(amount) && amount > 0,
    )
  );
}

/** Read the embedded studio's finished-session log without modifying its records. */
export function readStudioWorkouts(raw: string | null, profile: string): ProgressionWorkout[] {
  let stored: unknown;
  try {
    stored = raw ? JSON.parse(raw) : undefined;
  } catch {
    return [];
  }
  const sessions = record(stored)?.sessions;
  if (!Array.isArray(sessions)) return [];

  const today = workoutDateKey();
  const sessionsByTime = new Map<string, Set<string>>();
  return sessions.flatMap((row) => {
    const session = record(row);
    if (
      !session ||
      typeof session.d !== "string" ||
      !Array.isArray(session.ex) ||
      !Number.isFinite(Date.parse(session.d))
    )
      return [];
    const date = workoutDateKey(new Date(session.d));
    if (date > today) return [];
    // Manual records can share a timestamp. Keep separate positions for distinct logs.
    const source = JSON.stringify([profile, session.d, session.r ?? null]);
    const fingerprint = JSON.stringify(session.ex);
    const sameTime = sessionsByTime.get(source) ?? new Set<string>();
    if (sameTime.has(fingerprint)) return [];
    const position = sameTime.size;
    sameTime.add(fingerprint);
    sessionsByTime.set(source, sameTime);
    const exercises = session.ex.flatMap((value: unknown) => {
      const exercise = record(value);
      if (
        typeof exercise?.id !== "string" ||
        !Array.isArray(exercise.s) ||
        !exercise.s.some(hasWork)
      )
        return [];
      const known = studioExercises.get(exercise.id);
      return known ? [known] : [];
    });
    if (!exercises.length) return [];
    const id = `studio:${source}:${position}`;
    const label =
      typeof session.n === "string" && session.n.trim()
        ? `${session.n} · Gym Studio`
        : "Gym Studio workout";
    return [{ id, date, label, exercises }];
  });
}
