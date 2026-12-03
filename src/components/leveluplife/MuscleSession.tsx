import { gymManeArtUrl } from "@/lib/leveluplife/exercises/gymmaneArt";
import { useState } from "react";
import { Play, Plus } from "lucide-react";
import { GYM_EXERCISES } from "@/lib/leveluplife/exercises/gymmaneCatalog";
import type { WorkoutRoutine } from "@/lib/leveluplife/types";
import { GymBodyMap, gymMuscles, type GymMuscle } from "./GymBodyMap";

const equipment = [...new Set(GYM_EXERCISES.map((exercise) => exercise.gymMane!.equipment))].sort();
const muscleName = (value: GymMuscle) => value === "lowerback" ? "lower back" : value;

export function MuscleSession({ active, onStart, onEdit }: {
  active: boolean;
  onStart: (routine: WorkoutRoutine) => void;
  onEdit: (routine: WorkoutRoutine) => void;
}) {
  const [muscles, setMuscles] = useState<GymMuscle[]>([]);
  const [kit, setKit] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const groups = muscles.map((muscle) =>
    GYM_EXERCISES.filter(({ gymMane }) => gymMane!.muscle === muscle && (!kit || gymMane!.equipment === kit)));
  // Offer two moves for each target, then let the lifter refine the session.
  const matches = groups.flat();
  const selected = matches.filter(({ id }) => chosen.includes(id));
  function chooseTargets(next: GymMuscle[], equipment: string) {
    setMuscles(next);
    setKit(equipment);
    setChosen(next.flatMap((muscle) => GYM_EXERCISES
      .filter(({ gymMane }) => gymMane!.muscle === muscle && (!equipment || gymMane!.equipment === equipment))
      .slice(0, 2).map(({ id }) => id)));
  }
  function toggle(muscle: GymMuscle) {
    chooseTargets(muscles.includes(muscle) ? muscles.filter((item) => item !== muscle) : [...muscles, muscle], kit);
  }
  function routine(): WorkoutRoutine {
    return { id: crypto.randomUUID(), name: muscles.map(muscleName).join(" & ").slice(0, 64),
      exercises: selected.map(({ id, defaultReps: target, defaultRest: rest }) => ({ id, target, rest })) };
  }
  return (
    <details className="gym-panel mb-5 p-4">
      <summary className="cursor-pointer text-lg font-bold">Train by muscle</summary>
      <div className="mt-3 space-y-3">
        <p className="text-sm text-muted-foreground">Choose muscles on the map to build a session.</p>
        <GymBodyMap muscleColor={(m) => muscles.includes(m) ? "var(--primary)" : "#596067"} onSelect={toggle} />
        <div className="flex flex-wrap gap-1">
          {gymMuscles.map((m) => <button key={m} className="gym-pill text-xs capitalize" aria-pressed={muscles.includes(m)}
            onClick={() => toggle(m)}>{muscleName(m)}</button>)}
        </div>
        <label className="flex justify-between gap-2 text-sm">Available equipment
          <select className="rounded-lg border border-border bg-background p-1" value={kit} onChange={(event) => chooseTargets(muscles, event.target.value)}>
            <option value="">All equipment</option>
            {equipment.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        {muscles.length > 0 && (matches.length ? (
          <fieldset className="max-h-60 overflow-y-auto rounded-xl border border-border p-2">
            <legend className="px-2 text-sm">Session exercises · {selected.length} selected</legend>
            {matches.map((move) => <label key={move.id} className="flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 text-sm has-checked:bg-primary/10">
              <input type="checkbox" checked={chosen.includes(move.id)} onChange={({ target }) =>
                setChosen((ids) => target.checked ? [...ids, move.id] : ids.filter((id) => id !== move.id))} />
              {gymManeArtUrl(move.id, false) && <img src={gymManeArtUrl(move.id, false)} alt="" loading="lazy" className="size-10 shrink-0 object-contain" />}
              {move.name}
            </label>)}
          </fieldset>
        ) : <p className="text-sm">No matches for this equipment.</p>)}
        <div className="flex flex-wrap gap-2">
          <button className="gym-pill gym-primary inline-flex items-center gap-2 disabled:opacity-50" disabled={active || !selected.length} onClick={() => onStart(routine())}><Play size={16} /> Start session</button>
          <button className="gym-pill inline-flex items-center gap-2 disabled:opacity-50" disabled={!selected.length} onClick={() => onEdit(routine())}><Plus size={16} /> Build routine</button>
        </div>
      </div>
    </details>
  );
}
