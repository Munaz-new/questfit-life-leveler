import { exerciseById } from "./exercises/library";
import { effortShare } from "./gymCalculators";
import type { SummaryState, WorkoutSet } from "./types";

export function workingSets(session: SummaryState) {
  return (session.loggedSets ?? []).filter(s => s.kind !== "Warm-up");
}
export function estimatedMax(set: WorkoutSet) {
  if (!set.reps || !set.weightKg || set.kind === "Warm-up") return 0;
  if (set.rpe != null && set.reps <= 12 && set.rpe >= 6 && set.rpe <= 10) return set.weightKg / effortShare(set.reps, set.rpe);
  return set.weightKg * (1 + set.reps / 30);
}
export function exerciseStats(sets: WorkoutSet[]) {
  const result = { sets: 0, reps: 0, volume: 0, bestReps: 0, topLoad: 0, max: 0 };
  for (const set of sets) {
    if (set.kind === "Warm-up") continue;
    result.sets++;
    result.reps += set.reps ?? 0;
    result.volume += (set.reps ?? 0) * (set.weightKg ?? 0);
    result.topLoad = Math.max(result.topLoad, set.weightKg ?? 0);
    result.bestReps = Math.max(result.bestReps, set.reps ?? 0);
    result.max = Math.max(result.max, estimatedMax(set));
  }
  return result;
}

const referenceLifts = [
  { name: "Squat", ratio: 1, ids: ["qXTaZnJ"] },
  { name: "Deadlift", ratio: 1.2, ids: ["ila4NZS"] },
  { name: "Bench press", ratio: .75, ids: ["EIeI8Vf"] },
  { name: "Row", ratio: .52, ids: ["eZyBC3j"] },
  { name: "Overhead press", ratio: .45, ids: ["Kyd9Rz5","kTbSH9h"] },
];

// GymMane compares each major lift with the median implied squat strength of the group.
export function strengthBalance(sessions: SummaryState[], since: string) {
  const best = new Map<string, number>();
  for (const s of sessions.filter(s => s.date >= since)) {
    for (const set of workingSets(s)) {
      const id = exerciseById(set.exerciseId)?.gymMane?.id;
      if (id) best.set(id, Math.max(estimatedMax(set), best.get(id) ?? 0));
    }
  }
  const lifts = referenceLifts.map(lift => ({ ...lift, max: Math.max(...lift.ids.map(id => best.get(id) ?? 0)) })).filter(lift => lift.max > 0);
  if (lifts.length < 3) return [];
  const reference = lifts.map(lift => lift.max / lift.ratio).sort((a,b) => a-b);
  const median = (reference[Math.floor((reference.length - 1) / 2)] + reference[Math.floor(reference.length / 2)]) / 2;
  return lifts.map(lift => ({ name: lift.name, max: lift.max, target: median * lift.ratio }));
}
