import type { AppState } from "./types";

export function scheduledRoutineId(
  { gymSchedule, workoutHistory }: Pick<AppState, "gymSchedule" | "workoutHistory">,
  date: Date,
): string | undefined {
  const { mode, week, rotation } = gymSchedule;
  if (mode === "fixed") return week[(date.getDay() + 6) % 7] || undefined;
  const last = workoutHistory.find(
    (session) => !session.partial && session.protocolId.startsWith("routine-"),
  );
  const lastIndex = rotation.findIndex((id) => last?.protocolId === `routine-${id}`);
  return rotation[(lastIndex + 1) % rotation.length];
}
