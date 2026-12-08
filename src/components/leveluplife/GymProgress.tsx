import { muscleLabel } from "@/lib/leveluplife/exercises/muscleLabel";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { differenceInCalendarDays, parseISO, startOfWeek, subDays, format } from "date-fns";
import { NotebookPen } from "lucide-react";
import { GymBodyMap, gymMuscleGroups, gymMuscles, type GymMuscle } from "./GymBodyMap";
import { EXERCISES, exerciseById } from "@/lib/leveluplife/exercises/library";
import { estimatedMax, workingSets } from "@/lib/leveluplife/workoutAnalytics";
import { useApp } from "@/lib/leveluplife/store";
import type { SummaryState } from "@/lib/leveluplife/types";

const views = ["Week", "30D", "Recovery", "Untrained"] as const;
const colors = ["#484848", "#793f29", "#aa5d31", "#e68c41", "#ffc36f"];

export function GymProgress({ sessions }: { sessions: SummaryState[] }) {
  const [view, setView] = useState<(typeof views)[number]>("30D");
  const [selected, setSelected] = useState<GymMuscle>("trapezius");
  const { state, setMuscleTarget } = useApp();
  const allSets = sessions.flatMap(workingSets);
  const now = new Date();
  const today = format(now, "yyyy-MM-dd");
  const since = format(view === "Week" ? startOfWeek(now, {weekStartsOn: 1}) : subDays(now, 29), "yyyy-MM-dd");
  const counts = new Map<string, number>();
  const fatigue = new Map<string, number>();
  const latest = new Map<string, string>();
  const tops = new Map<string, number>();
  const recoveryHours: Partial<Record<GymMuscle, number>> = {chest:60, back:60, lowerback:72, quads:72, glutes:72, hamstrings:72, forearm:36, calves:36, abdomen:36, obliques:36};
  for (const set of allSets) tops.set(set.exerciseId, Math.max(estimatedMax(set), tops.get(set.exerciseId) ?? 0));
  for (const session of sessions) {
    if (session.date > today) continue;
    const age = differenceInCalendarDays(now, parseISO(session.date));
    const dose = new Map<GymMuscle, number>();
    for (const set of workingSets(session)) {
      const ex = exerciseById(set.exerciseId);
      if (!ex || ex.pattern === "mobility" || ex.pattern === "cardio") continue;
      const groups = new Map<GymMuscle, number>();
      for (const m of ex.secondaryMuscles) if (gymMuscleGroups[m]) groups.set(gymMuscleGroups[m], .5);
      for (const m of ex.primaryMuscles) if (gymMuscleGroups[m]) groups.set(gymMuscleGroups[m], 1);
      const effort = set.rpe == null ? (set.kind === "Failure" ? 1.2 : 1) : Math.max(.4, Math.min(1.3, (set.rpe-5)/4));
      const repDose = set.reps ? Math.max(.8,Math.min(1.2,.7 + .03*set.reps)) : 1;
      const top = tops.get(set.exerciseId) ?? 0;
      const rm = estimatedMax(set);
      const intensity = top > 0 && rm > 0 ? Math.max(.6, Math.min(1.1,.55+.5*rm/top)) : 1;
      for (const [muscle, share] of groups) {
        if (session.date >= since) counts.set(muscle,(counts.get(muscle) ?? 0)+share);
        if (session.date > (latest.get(muscle) ?? "")) latest.set(muscle,session.date);
        if (age <= 8) dose.set(muscle,(dose.get(muscle) ?? 0)+share*effort*repDose*intensity);
      }
    }
    for (const [muscle, load] of dose) {
      const tau = (recoveryHours[muscle] ?? 48) / 3 * Math.min(1.5,.8+.04*load);
      fatigue.set(muscle,(fatigue.get(muscle) ?? 0)+load*Math.exp(-age*24/tau));
    }
  }
  const goal = (m: GymMuscle) => state.muscleTargets?.[m] ?? 12;
  const periodGoal = (m: GymMuscle) => goal(m) * (view === "Week" ? 1 : 30/7);
  const daysSince = (m: GymMuscle) => latest.has(m) ? differenceInCalendarDays(now,parseISO(latest.get(m)!)) : Infinity;
  const recovered = (m: GymMuscle) => Math.max(0,1-(fatigue.get(m) ?? 0)/8);
  const selectedCount = counts.get(selected) ?? 0;
  const label = muscleLabel(selected);
  const suggestions = EXERCISES.filter(ex => ex.primaryMuscles.some(m => gymMuscleGroups[m] === selected)).slice(0, 4);
  const stats = [
    ["Sessions", sessions.length, ""],
    ["Sets", allSets.length, ""],
    [
      "Time",
      Math.round(sessions.reduce((total, session) => total + session.durationSec, 0) / 60),
      "min",
    ],
    [
      "Lifted",
      Math.round(allSets.reduce((total, set) => total + (set.weightKg ?? 0) * (set.reps ?? 0), 0)),
      "kg",
    ],
  ] as const;

  return (
    <div className="mb-6 space-y-4">
      <div className="grid grid-cols-2 gap-3">
        {stats.map(([name, value, unit]) => (
          <div key={name} className="gym-panel p-4">
            <p className="text-xs font-bold uppercase tracking-[.18em] text-muted-foreground">{name}</p>
            <p className="mt-3 text-3xl font-bold">
              {value.toLocaleString()} <span className="text-sm text-muted-foreground">{unit}</span>
            </p>
          </div>
        ))}
      </div>
      <section className="gym-panel space-y-4 p-4">
        <h2 className="text-xs font-bold uppercase tracking-[.18em] text-muted-foreground">Muscle map</h2>
        <div className="flex rounded-full bg-secondary p-1 text-xs">
          {views.map((item) => (
            <button
              key={item}
              className="gym-pill flex-1 !px-2"
              aria-pressed={item === view}
              onClick={() => setView(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <GymBodyMap
          selected={selected}
          onSelect={setSelected}
          muscleColor={(name) => {
            const count = counts.get(name) ?? 0;
            const fraction = view === "Recovery" ? 1 - recovered(name)
              : view === "Untrained" ? Math.min(1, daysSince(name)/30) : count/periodGoal(name);
            const shade = Math.min(4, Math.ceil(4*fraction));
            return colors[shade];
          }}
        />
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{view === "Untrained" ? "Recent" : view === "Recovery" ? "Recovered" : "Untouched"}</span>
          <span className="flex flex-1 gap-1">
            {colors.map((color) => (
              <span key={color} className="h-2 flex-1 rounded-sm" style={{ background: color }} />
            ))}
          </span>
          <span>{view === "Untrained" ? "30+ days" : view === "Recovery" ? "Fatigued" : "Target volume"}</span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="capitalize">
            <span className="sr-only">Muscle</span>
            <select
              aria-label="Muscle"
              value={selected}
              className="rounded-full bg-secondary px-3 py-2"
              onChange={(event) => setSelected(event.target.value as typeof selected)}
            >
              {gymMuscles.map((name) => (
                <option key={name} value={name}>
                  {muscleLabel(name)}
                </option>
              ))}
            </select>
          </label>
          <p className="text-sm capitalize text-muted-foreground" aria-label={`${label} set count`}>
            {view === "Recovery" ? `${Math.round(100*recovered(selected))}% estimated recovery`
              : view === "Untrained" ? (latest.has(selected) ? `${daysSince(selected)} days since trained` : "No recorded sets")
              : `${selectedCount} ${selectedCount === 1 ? "set" : "sets"}`}
          </p>
        </div>
        {(view === "Week" || view === "30D") && <label className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          Weekly target for {label}
          <select className="rounded-lg border bg-background px-2 py-1" value={goal(selected)} onChange={e => setMuscleTarget(selected,Number(e.target.value))}>
            {Array.from({length:40}, (_,i) => <option key={i} value={i+1}>{i+1} sets</option>)}
          </select>
        </label>}
        {suggestions.length > 0 && <section aria-live="polite" className="mt-4 border-t border-border pt-4">
          <h3 className="mb-2 font-semibold capitalize">{label} training suggestions</h3>
          <ul className="grid gap-2 sm:grid-cols-2">{suggestions.map(ex =>
            <li key={ex.id}><Link to="/exercises/$id" params={{id: ex.id}} className="glass flex min-h-12 items-center justify-between gap-2 rounded-xl px-3 py-2">
              <span>{ex.name}</span><span aria-hidden="true">→</span>
            </Link></li>
          )}</ul>
        </section>}
      </section>
      <Link to="/journal" className="gym-pill flex items-center gap-2">
        <NotebookPen size={18} /> Journal
      </Link>
    </div>
  );
}
