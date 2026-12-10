import { ROUTINE_MOVES } from "./patterns";
import { parseTarget } from "./xp";
import type { Session } from "./builder";
import type { WorkoutRoutine } from "../types";

const moveById = new Map(ROUTINE_MOVES.map(move => [move.id, move]));

export function sessionForRoutine(routine: WorkoutRoutine): Session | null {
  const main = routine.exercises.flatMap(({ id, target, rest }) => {
    const move = moveById.get(id);
    return move ? [{ ...move, reps: target, rest }] : [];
  });
  if (!main.length) return null;
  const duration = main.reduce((total, move) => {
    const target = parseTarget(move.reps);
    const seconds = target.kind === "time" ? target.seconds * (target.sets ?? 1) : target.sets * 30;
    return total + seconds + move.rest;
  }, 0);
  return {
    id: crypto.randomUUID(),
    protocolId: `routine-${routine.id}`,
    protocolName: routine.name,
    reason: "Your saved routine.",
    durationMin: Math.ceil(duration / 60),
    intensity: "moderate",
    warmup: [], main, cooldown: [],
  };
}
