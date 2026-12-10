import { recordedDateLabel } from "@/lib/leveluplife/workoutActivity";
import { useState } from "react";
import { addDays, addMonths, format, getDaysInMonth, startOfMonth, startOfWeek } from "date-fns";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/leveluplife/Shell";
import { exerciseById } from "@/lib/leveluplife/exercises/library";
import { exerciseStats, workingSets } from "@/lib/leveluplife/workoutAnalytics";
import type { SummaryState } from "@/lib/leveluplife/types";

const PAGE_SIZE = 10;

function downloadCsv(rows: (string | number)[][], filename: string) {
  const csv = rows
    .map((row) =>
      row
        .map((cell) => {
          const value = String(cell);
          const safe =
            typeof cell === "string" && /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
          return `"${safe.replaceAll('"', '""')}"`;
        })
        .join(","),
    )
    .join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportWorkouts(sessions: SummaryState[]) {
  const rows = [
    [
      "Date",
      "Workout",
      "Status",
      "Duration (seconds)",
      "Exercises completed",
      "Exercises planned",
      "XP",
    ],
    ...sessions.map((session) => [
      session.date,
      session.protocolName,
      session.partial ? "Partial" : "Completed",
      session.durationSec,
      session.completedMoves,
      session.totalMoves,
      session.xpEarned ?? "",
    ]),
  ];
  downloadCsv(rows, "levelup-workouts.csv");
}

function exportSets(sessions: SummaryState[]) {
  downloadCsv(
    [
      ["Date", "Workout", "Exercise", "Set", "Reps", "Load (kg)", "Set type", "RPE", "RIR", "Note"],
      ...sessions.flatMap((session) => {
        const counts = new Map<string, number>();
        return (session.loggedSets ?? []).map((set) => {
          const number = (counts.get(set.exerciseId) ?? 0) + 1;
          counts.set(set.exerciseId, number);
          return [
            session.date,
            session.protocolName,
            exerciseById(set.exerciseId)?.name ?? set.exerciseId,
            number,
            set.reps ?? "",
            set.weightKg ?? "",
            set.kind ?? "Normal",
            set.rpe ?? "",
            set.rpe === undefined ? "" : 10 - set.rpe,
            set.note ?? "",
          ];
        });
      }),
    ],
    "levelup-sets.csv",
  );
}

export function WorkoutHistory({ sessions }: { sessions: SummaryState[] }) {
  const [limit, setLimit] = useState(PAGE_SIZE);

  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [day, setDay] = useState("");
  const monthKey = format(month,"yyyy-MM");
  const monthSessions = sessions.filter(s => s.date.startsWith(monthKey));
  const counts = new Map<string, number>();
  for (const s of monthSessions) counts.set(s.date, (counts.get(s.date) ?? 0) + 1);
  const sets = exerciseStats(monthSessions.flatMap(workingSets));
  const visible = day ? sessions.filter(s => s.date === day) : sessions;
  const start = startOfWeek(month, { weekStartsOn: 1 });
  const cells = Math.ceil((((month.getDay() + 6) % 7) + getDaysInMonth(month)) / 7) * 7;
  function changeMonth(delta: number) { setMonth(addMonths(month, delta)); setDay(""); }
  return (
    <GlassCard className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Workout history</h2>
        {sessions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => exportWorkouts(sessions)}>
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
            {sessions.some(({ loggedSets }) => loggedSets?.length) && (
              <Button size="sm" variant="outline" onClick={() => exportSets(sessions)}>
                <Download className="h-4 w-4" /> Export sets
              </Button>
            )}
          </div>
        )}
      </div>
      {sessions.length > 0 && <section className="my-4 rounded-xl border border-border p-3">
        <div className="flex items-center justify-between">
          <button className="gym-pill" aria-label="Previous training month" onClick={() => changeMonth(-1)}><ChevronLeft size={16}/></button>
          <h3 className="font-semibold">{format(month, "MMMM yyyy")}</h3>
          <button className="gym-pill" aria-label="Next training month" onClick={() => changeMonth(1)}><ChevronRight size={16}/></button>
        </div>
        <p className="my-3 text-center text-xs text-muted-foreground">{monthSessions.length} sessions · {sets.sets} working sets · {Math.round(sets.volume).toLocaleString()} kg lifted · {Math.round(monthSessions.reduce((sum,s) => sum + s.durationSec, 0)/60)} min</p>
        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {["M","T","W","T","F","S","S"].map((s,i) => <span className="p-1" key={i}>{s}</span>)}
          {Array.from({length:cells}, (_,i) => {
            const d = addDays(start,i), key = format(d,"yyyy-MM-dd"), n = counts.get(key) ?? 0;
            return !key.startsWith(monthKey) ? <span key={key}/> : <button key={key} aria-label={key + ", " + n + " sessions"} aria-pressed={day === key}
              onClick={() => { setDay(day === key ? "" : key); setLimit(PAGE_SIZE); }} className={"min-h-9 rounded-md aria-pressed:ring-2 aria-pressed:ring-primary " + (n ? "bg-primary/25 font-bold" : "text-muted-foreground")}>{d.getDate()}</button>;
          })}
        </div>
        {day && <button className="mt-2 text-xs underline" onClick={() => setDay("")}>Show all dates</button>}
      </section>}
      {sessions.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Your workouts will appear here after you finish a session.
        </p>
      ) : (
        <ol className="mt-2 divide-y divide-border">
          {visible.slice(0, limit).map((session, index) => (
            <li
              key={sessions.length - index}
              className="py-3"
            >
              <details><summary className="cursor-pointer"><span className="break-words text-sm font-medium">{session.protocolName}</span></summary><div className="mt-2 min-w-0">

                <p className="mt-1 text-xs text-muted-foreground">
                  <time dateTime={session.date}>
                    {recordedDateLabel(session.date, "MMM d, yyyy")}
                  </time>
                  {" · "}
                  {session.completedMoves}/{session.totalMoves} exercises
                  {" · "}
                  {session.partial ? "Partial" : "Completed"}
                </p>
              </div>
              <p className="text-sm">{session.xpEarned === undefined ? "XP amount unavailable" : `${session.xpEarned} XP`} · {Math.round(session.durationSec / 60)} min</p>
              <ul className="mt-2 space-y-1">{(session.loggedSets ?? []).map((set,i) => <li key={i} className="border-t border-border py-1 text-sm">
                {exerciseById(set.exerciseId)?.name ?? set.exerciseId} · {set.kind ?? "Normal"}{set.reps != null && " · " + set.reps + " reps"}{set.weightKg != null && " · " + set.weightKg + " kg"}{set.rpe != null && " · RPE " + set.rpe}{set.note && <p className="text-xs text-muted-foreground">{set.note}</p>}
              </li>)}</ul></details>
            </li>
          ))}
        </ol>
      )}
      {day && !visible.length && <p className="text-sm text-muted-foreground">No workouts on this day.</p>}
      {limit < visible.length && (
        <Button variant="ghost" className="mt-2 w-full" onClick={() => setLimit(limit + PAGE_SIZE)}>
          Show more workouts
        </Button>
      )}
    </GlassCard>
  );
}
