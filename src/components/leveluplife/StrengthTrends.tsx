import { useMemo, useState } from "react";
import { format, subDays } from "date-fns";
import { exerciseById } from "@/lib/leveluplife/exercises/library";
import { exerciseStats, strengthBalance, workingSets } from "@/lib/leveluplife/workoutAnalytics";
import type { SummaryState, WorkoutSet } from "@/lib/leveluplife/types";

const metrics = {
  max: ["Estimated one-rep max", "kg"],
  topLoad: ["Heaviest set", "kg"],
  bestReps: ["Most reps in one set", "reps"],
  reps: ["Total reps", "reps"],
  volume: ["Volume", "kg"],
  sets: ["Working sets", "sets"],
} as const;
type Metric = keyof typeof metrics;

export function StrengthTrends({ sessions }: { sessions: SummaryState[] }) {
  const [selected, setSelected] = useState("");
  const [metric, setMetric] = useState<Metric>("max");
  const ids = useMemo(() => Array.from(new Set(sessions.flatMap(s => workingSets(s).map(set => set.exerciseId)))).sort((a,b) =>
    (exerciseById(a)?.name ?? a).localeCompare(exerciseById(b)?.name ?? b)), [sessions]);
  const id = ids.includes(selected) ? selected : ids[0];
  const days = useMemo(() => {
    const byDay = new Map<string, WorkoutSet[]>();
    for (const session of sessions) {
      const sets = workingSets(session).filter(set => set.exerciseId === id);
      if (sets.length) byDay.set(session.date, [...(byDay.get(session.date) ?? []), ...sets]);
    }
    return Array.from(byDay, ([date,sets]) => ({date, ...exerciseStats(sets)})).sort((a,b) => a.date.localeCompare(b.date));
  }, [id,sessions]);
  const balance = useMemo(() => strengthBalance(sessions, format(subDays(new Date(),120), "yyyy-MM-dd")), [sessions]);
  if (!days.length) return null;
  const high = Math.max(...days.map(d => d[metric]));
  const last = days.slice(-12);
  return <section className="gym-panel mb-6 space-y-4 p-5">
    <h2 className="font-semibold">Strength trends and records</h2>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="grid gap-1 text-xs">Exercise
        <select className="h-11 rounded-lg border bg-background px-2 text-sm" value={id} onChange={e => setSelected(e.target.value)}>{ids.map(key => <option value={key} key={key}>{exerciseById(key)?.name ?? key}</option>)}</select>
      </label>
      <label className="grid gap-1 text-xs">Metric
        <select className="h-11 rounded-lg border bg-background px-2 text-sm" value={metric} onChange={e => setMetric(e.target.value as Metric)}>{(Object.keys(metrics) as Metric[]).map(k => <option key={k} value={k}>{metrics[k][0]}</option>)}</select>
      </label>
    </div>
    <p><span className="text-sm text-muted-foreground">Personal best</span> <strong>{Number(high.toFixed(1))} {metrics[metric][1]}</strong></p>
    <ol className="grid gap-1" aria-label="Last 12 training dates">{last.map(day => <li className="grid grid-cols-[6rem_1fr_4rem] items-center gap-2 text-xs" key={day.date}>
      <time>{day.date}</time><div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-primary" style={{width: (high ? day[metric]/high*100 : 0)+"%"}}/></div>
      <span className="text-right">{Number(day[metric].toFixed(1))}</span>
    </li>)}</ol>
    {balance.length > 0 && <details><summary className="cursor-pointer text-sm font-bold">Strength balance · last 120 days</summary>
       <p className="my-2 text-xs text-muted-foreground">Estimated max compared with the reference load for your recorded lifts.</p>
       {balance.map(lift => <p className="flex justify-between gap-2 text-sm" key={lift.name}><span>{lift.name}</span><span>{lift.max.toFixed(1)} / {lift.target.toFixed(1)} kg</span></p>)}
    </details>}
  </section>;
}
