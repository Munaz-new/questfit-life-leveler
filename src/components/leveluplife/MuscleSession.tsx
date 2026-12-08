import { muscleLabel } from "@/lib/leveluplife/exercises/muscleLabel";
import { gymManeArtUrl } from "@/lib/leveluplife/exercises/gymmaneArt";
import { generatePlans } from "@/lib/leveluplife/exercises/muscleCoach";
import { useApp } from "@/lib/leveluplife/store";
import { Link, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { Play, Plus } from "lucide-react";
import { GYM_EXERCISES } from "@/lib/leveluplife/exercises/gymmaneCatalog";
import type { WorkoutRoutine } from "@/lib/leveluplife/types";
import { GymBodyMap, gymMuscles, type GymMuscle } from "./GymBodyMap";

const equipment = [...new Set(GYM_EXERCISES.map((exercise) => exercise.gymMane!.equipment))].sort();
const muscleName = (value: GymMuscle) => (value === "lowerback" ? "lower back" : value);

export function MuscleSession({
  active,
  onStart,
  onEdit,
}: {
  active: boolean;
  onStart: (routine: WorkoutRoutine) => void;
  onEdit: (routine: WorkoutRoutine) => void;
}) {
  const expanded = useRouterState({ select: (s) => s.location.hash === "muscles" });
  const { state } = useApp();
  const [preview, setPreview] = useState("");
  const [minutes, setMinutes] = useState<number>(state.checkin?.timeMin ?? 20);
  const [coachKit, setCoachKit] = useState("profile");
  const [muscles, setMuscles] = useState<GymMuscle[]>([]);
  const [kit, setKit] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const groups = muscles.map((muscle) =>
    GYM_EXERCISES.filter(
      ({ gymMane }) => gymMane!.muscle === muscle && (!kit || gymMane!.equipment === kit),
    ),
  );
  // Offer two moves for each target, then let the lifter refine the session.
  const matches = groups.flat();
  const selected = matches.filter(({ id }) => chosen.includes(id));
  function chooseTargets(next: GymMuscle[], equipment: string) {
    setMuscles(next);
    setKit(equipment);
    setChosen(
      next.flatMap((muscle) =>
        GYM_EXERCISES.filter(
          ({ gymMane }) =>
            gymMane!.muscle === muscle && (!equipment || gymMane!.equipment === equipment),
        )
          .slice(0, 2)
          .map(({ id }) => id),
      ),
    );
  }
  const plans = muscles.length
    ? generatePlans(muscles, coachKit, minutes, state)
    : [];
  const plan = plans.find((p) => p.name === preview);
  function toggle(muscle: GymMuscle) {
    setPreview("");
    chooseTargets(
      muscles.includes(muscle) ? muscles.filter((item) => item !== muscle) : [...muscles, muscle],
      kit,
    );
  }
  function routine(): WorkoutRoutine {
    return {
      id: crypto.randomUUID(),
      name: muscles.map(muscleName).join(" & ").slice(0, 64),
      exercises: selected.map(({ id, defaultReps: target, defaultRest: rest }) => ({
        id,
        target,
        rest,
      })),
    };
  }
  return (
    <details id="muscles" open={expanded || undefined} className="gym-panel mb-5 p-4">
      <summary className="cursor-pointer text-lg font-bold">Train by muscle</summary>
      <div className="mt-3 space-y-3">
        <p className="text-sm text-muted-foreground">
          Choose muscles on the map to build a session.
        </p>
        <div className="[&>svg]:max-h-40">
          <GymBodyMap
            muscleColor={(m) =>
              plan?.groups.includes(m) || muscles.includes(m) ? "var(--primary)" : "#596067"
            }
            onSelect={toggle}
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {gymMuscles.map((m) => (
            <button
              key={m}
              className="rounded-md px-2 py-1 text-xs capitalize aria-pressed:bg-primary/20"
              aria-pressed={muscles.includes(m)}
              onClick={() => toggle(m)}
            >
              {muscleLabel(m)}
            </button>
          ))}
        </div>
        {muscles.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-semibold">Recommended workouts</h2>
            {active && <Link className="block underline" to="/workout/play">Resume your current workout to finish it before starting another.</Link>}
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Recommendation equipment"
                value={coachKit}
                onChange={(e) => setCoachKit(e.target.value)}
              >
                <option value="profile">My equipment</option>
                <option value="all">Full gym</option>
                {equipment.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <select
                aria-label="Workout duration"
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value))}
              >
                {[5, 10, 20, 30, 40, 60].map((n) => (
                  <option key={n} value={n}>
                    {n} min
                  </option>
                ))}
              </select>
            </div>
            {!plans.length && (
              <p>
                No suitable strength movement for this target and equipment. Choose another setup or
                build a custom session.
              </p>
            )}
            {plans.map((p) => {
              const asRoutine = () => ({
                id: crypto.randomUUID(),
                name: p.name,
                exercises: p.exercises,
              });
              return (
                <article key={p.name} className="border-b border-border pb-3">
                  <h3 className="font-semibold">{p.name}</h3>
                  <p className="text-sm capitalize">{p.groups.join(" · ")}</p>
                  <p className="text-sm">
                    {p.minutes} min · {p.exercises.length} exercises · {p.level}
                  </p>
                  <p className="text-sm text-muted-foreground">{p.reason}</p>
                  <div className="flex gap-4 py-2">
                    <button className="min-h-11" aria-expanded={preview === p.name} onClick={() => setPreview(preview === p.name ? "" : p.name)}>
                      Preview
                    </button>
                    <button
                      className="min-h-11 font-semibold text-primary disabled:opacity-50"
                      disabled={active}
                      onClick={() => onStart(asRoutine())}
                    >
                      Start workout
                    </button>
                  </div>
                  {preview === p.name && (
                    <div>
                      <p className="text-sm">
                        Warm up with easy movement and rehearse the first exercise at low effort.
                      </p>
                      {p.exercises.map((m) => {
                        const ex = GYM_EXERCISES.find((e) => e.id === m.id)!;
                        return (
                          <div className="flex items-center gap-2 py-1" key={m.id}>
                            <img
                              className="size-12 object-contain"
                              src={gymManeArtUrl(m.id, false)}
                              alt=""
                            />
                            <span>
                              {ex.name}
                              <small className="block">
                                {m.target} · {m.rest}s rest
                              </small>
                              <small className="block">
                                {muscleLabel(ex.gymMane!.muscle)} primary
                                {ex.secondaryMuscles.length
                                  ? " · assists: " +
                                    ex.secondaryMuscles.map(muscleLabel).join(", ")
                                  : ""}
                              </small>
                              {(() => {
                                const log = state.workoutHistory
                                  .slice()

                                  .flatMap((h) => h.loggedSets ?? [])
                                  .find(
                                    (set) => set.exerciseId === m.id && set.reps && set.weightKg,
                                  );
                                return (
                                  log && (
                                    <small className="block">
                                      Previously logged: {log.reps} reps at {log.weightKg} kg
                                    </small>
                                  )
                                );
                              })()}
                            </span>
                          </div>
                        );
                      })}
                      <button className="gym-pill" onClick={() => onEdit(asRoutine())}>
                        Customize workout
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        )}
        <details>
          <summary className="py-2 font-semibold">Build a custom session</summary>
          <label className="flex justify-between gap-2 text-sm">
            Available equipment
            <select
              className="rounded-lg border border-border bg-background p-1"
              value={kit}
              onChange={(event) => chooseTargets(muscles, event.target.value)}
            >
              <option value="">All equipment</option>
              {equipment.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          {muscles.length > 0 &&
            (matches.length ? (
              <fieldset className="max-h-60 overflow-y-auto rounded-xl border border-border p-2">
                <legend className="px-2 text-sm">
                  Session exercises · {selected.length} selected
                </legend>
                {matches.map((move) => (
                  <label
                    key={move.id}
                    className="flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 text-sm has-checked:bg-primary/10"
                  >
                    <input
                      className="sr-only peer"
                      type="checkbox"
                      checked={chosen.includes(move.id)}
                      onChange={({ target }) =>
                        setChosen((ids) =>
                          target.checked ? [...ids, move.id] : ids.filter((id) => id !== move.id),
                        )
                      }
                    />
                    <span
                      aria-hidden="true"
                      className="grid size-6 place-items-center rounded-full border border-border peer-focus-visible:outline"
                    >
                      {chosen.includes(move.id) ? "✓" : "+"}
                    </span>
                    {gymManeArtUrl(move.id, false) && (
                      <img
                        src={gymManeArtUrl(move.id, false)}
                        alt=""
                        loading="lazy"
                        className="size-10 shrink-0 object-contain"
                      />
                    )}
                    {move.name}
                  </label>
                ))}
              </fieldset>
            ) : (
              <p className="text-sm">No matches for this equipment.</p>
            ))}
          <div className="flex flex-wrap gap-2">
            <button
              className="gym-pill gym-primary inline-flex items-center gap-2 disabled:opacity-50"
              disabled={active || !selected.length}
              onClick={() => onStart(routine())}
            >
              <Play size={16} /> Start session
            </button>
            <button
              className="gym-pill inline-flex items-center gap-2 disabled:opacity-50"
              disabled={!selected.length}
              onClick={() => onEdit(routine())}
            >
              <Plus size={16} /> Build routine
            </button>
          </div>
        </details>
      </div>
    </details>
  );
}
