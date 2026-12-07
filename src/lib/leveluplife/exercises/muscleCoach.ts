import { GYM_EXERCISES } from "./gymmaneCatalog";
import type { AppState, WorkoutRoutine } from "../types";
import { gymMuscleGroups, type GymMuscle } from "@/components/leveluplife/GymBodyMap";

const splits: Record<string, GymMuscle[]> = {
  "Pull Day": ["back", "biceps", "forearm", "trapezius"],
  "Complete Arm Day": ["biceps", "triceps", "forearm"],
  "Push Day": ["chest", "shoulders", "triceps"],
  "Upper Body": ["back", "chest", "shoulders"],
  "Shoulder & Upper Back": ["shoulders", "trapezius", "back"],
  "Leg Day": ["quads", "glutes", "hamstrings", "calves"],
  "Posterior Chain": ["glutes", "hamstrings", "lowerback", "back"],
  "Core Stability": ["abdomen", "obliques", "lowerback"],
  "Lower Body & Core": ["quads", "calves", "glutes", "abdomen", "obliques"],
};
export const coachCatalog = GYM_EXERCISES.filter((e) => e.category.startsWith("strength_"));
export const kitOptions = [...new Set(coachCatalog.map((e) => e.gymMane!.equipment))].sort();
export function generatePlans(
  selection: GymMuscle | GymMuscle[],
  kit: string,
  minutes: number,
  state: Pick<AppState, "profile" | "checkin" | "workoutHistory">,
  now = Date.now(),
) {
  const selected = Array.isArray(selection) ? [...new Set(selection)] : [selection];
  if (!selected.length) return [];
  const muscle = selected[0];
  const level = state.profile?.level ?? "beginner";
  const easy = state.checkin?.sore || state.checkin?.energy === "low";
  const strength = state.profile?.primaryGoal === "build_strength";
  const endurance = state.profile?.primaryGoal === "improve_endurance";
  const personal = state.profile?.equipment ?? [];
  const available = coachCatalog.filter((e) => {
    const gear = e.gymMane!.equipment;
    if (kit === "all") return true;
    if (gear === "Bodyweight") {
      // The source also labels bar, bench and suspension exercises as bodyweight.
      if (kit === "profile" && personal.includes("pullup") && /^(Pull-up|Chin-up)$/.test(e.name))
        return true;
      if (kit === "profile" && personal.includes("chair") && /chair/i.test(e.name)) return true;
      return !/\b(towel|post|pole|door|table|step platform|wall bars|bench|bar|rings?|machine|suspension|pull.up|chin.up|parallel bars|box|ball|chair|dip station)\b/i.test(
        [e.name, ...e.instructions].join(" "),
      );
    }
    return kit === "profile"
      ? (gear === "Band" && personal.includes("bands")) ||
          (gear === "Dumbbell" && personal.includes("dumbbells"))
      : gear === kit;
  });
  const weekly = new Map<string, number>(),
    last = new Map<string, number>();
  const previous = new Map<string, { reps: number; weightKg: number }>();
  const byId = new Map(coachCatalog.map((e) => [e.id, e]));
  for (const session of state.workoutHistory) {
    const date = Date.parse(session.date);
    if (!Number.isFinite(date) || date > now) continue;
    for (const set of session.loggedSets ?? []) {
      const e = byId.get(set.exerciseId);
      if (!e || set.kind === "Warm-up") continue;
      if (!previous.has(e.id) && set.reps && set.weightKg && set.weightKg > 0)
        previous.set(e.id, { reps: set.reps, weightKg: set.weightKg });
      for (const [group, weight] of [
        [e.gymMane!.muscle, 1],
        ...e.secondaryMuscles.map((s) => [gymMuscleGroups[s], 0.5]),
      ] as [string, number][]) {
        last.set(group, Math.max(last.get(group) ?? 0, date));
        if (now - date < 7 * 86400000) weekly.set(group, (weekly.get(group) ?? 0) + weight);
      }
    }
  }
  const templates = Object.entries(splits)
    .filter(([, gs]) => gs.includes(muscle))
    .slice(0, 2);
  templates.push([muscle[0].toUpperCase() + muscle.slice(1) + " Focus", [muscle]]);
  if (selected.length > 1) {
    templates.splice(0, templates.length, ["Selected muscles", selected], [
      "Complementary training", [...new Set([...selected, ...templates.flatMap(([, peers]) => peers)])],
    ]);
  }
  if (last.size) {
    const peers = [...new Set(templates.flatMap(([, gs]) => gs))]
      .filter((g) => g !== muscle)
      .sort(
        (a, b) =>
          (weekly.get(a) ?? 0) - (weekly.get(b) ?? 0) || (last.get(a) ?? 0) - (last.get(b) ?? 0),
      );
    templates.push(["Training history mix", [...new Set([...selected, ...peers.slice(0, 2)])]]);
  }
  return templates.flatMap(([name, groups]) => {
    const ranked = [...available]
      .filter((e) => level === "advanced" || e.difficulty !== "advanced")
      .sort((a, b) => Number(a.difficulty !== level) - Number(b.difficulty !== level));
    const moves: WorkoutRoutine["exercises"] = [];
    const targets = new Set<GymMuscle>();
    const families = new Set<string>();
    let seconds = 90;
    for (const group of [muscle, ...groups.filter((g) => g !== muscle), ...groups, ...groups]) {
      const candidates = ranked.filter((e) => !moves.some((m) => m.id === e.id));
      const family = (name: string) =>
        name
          .toLowerCase()
          .replace(
            /barbell|dumbbell|cable|machine|standing|seated|incline|decline|lying|single.arm|alternating/g,
            "",
          )
          .trim();
      const pool = candidates
        .filter((e) => !families.has(family(e.name)))
        .sort((a, b) => (moves.length ? 0 : b.secondaryMuscles.length - a.secondaryMuscles.length));
      const move =
        pool.find((e) => e.gymMane!.muscle === group) ||
        pool.find((e) => e.secondaryMuscles.some((s) => gymMuscleGroups[s] === group));
      if (!move) {
        if (!moves.length) return [];
        continue;
      }
      const gentle = easy || (weekly.get(group) ?? 0) >= 10;
      const goalReps = gentle ? 8 : endurance ? 15 : strength && level !== "beginner" ? 6 : 10;
      const baseline = previous.get(move.id);
      const reps = baseline ? Math.min(goalReps, Math.max(1, baseline.reps)) : goalReps;
      const rest = gentle ? 60 : strength ? 90 : 45;
      const time = move.gymMane!.loggingMode === "time";
      const work = time ? 30 : reps * 3;
      const sets = Math.min(
        gentle || minutes <= 10 ? 1 : level === "advanced" ? 3 : 2,
        Math.floor((minutes * 60 - seconds) / (work + rest)),
      );
      if (!sets) continue;
      moves.push({ id: move.id, target: time ? "30s" : sets + " × " + reps, rest });
      seconds += (time ? 1 : sets) * (work + rest);
      targets.add(move.gymMane!.muscle as GymMuscle);
      move.secondaryMuscles.forEach((s) => targets.add(gymMuscleGroups[s]));
      families.add(family(move.name));
      if (moves.length >= (easy ? 3 : level === "advanced" ? 6 : 4)) break;
    }
    if (!moves.length || !selected.every((group) => targets.has(group))) return [];
    const compound = (id: string) =>
      /press|squat|deadlift|lunge|row|pull.up|push.up|chin.up/i.test(byId.get(id)?.name ?? "");
    moves.sort((a, b) => Number(compound(b.id)) - Number(compound(a.id)));
    const reason =
      name === "Training history mix"
        ? "Pairs your selection with supporting groups with fewer recently logged sets."
        : groups.length === 1
          ? "Prioritizes movements that load your selected muscle."
          : "Combines " + groups.join(", ") + " where your equipment allows.";
    return [
      {
        name,
        groups: [...targets],
        minutes: Math.ceil(seconds / 60),
        level,
        exercises: moves,
        reason:
          reason +
          (easy
            ? " Volume reduced for your check-in."
            : weekly.has(muscle)
              ? ` Recent training: ${weekly.get(muscle)} weighted sets this week.`
              : ""),
      },
    ];
  });
}
