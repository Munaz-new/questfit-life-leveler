import { Check, Circle, Minus, Moon } from "lucide-react";
import type { getWorkoutActivity } from "@/lib/leveluplife/workoutActivity";

const shortDay = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const fullDay = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "short", day: "numeric" });

export function WeeklyWorkoutActivity({ activity }: { activity: ReturnType<typeof getWorkoutActivity> }) {
  const { workoutDays, plannedDays, completedPlannedDays, days } = activity;
  return (
    <section className="weekly-activity" aria-labelledby="weekly-activity-title">
      <div className="weekly-activity-heading">
        <h2 id="weekly-activity-title">This week</h2>
      </div>
      <p className="weekly-progress">
        {workoutDays} workout {workoutDays === 1 ? "day" : "days"}
        {plannedDays > 0 && <> · {completedPlannedDays} of {plannedDays} planned</>}
      </p>
      <ul className="weekly-days" role="list">
        {days.map((day) => {
          const status = day.isComplete ? "complete" : day.schedule === "rest" ? "rest" : day.isUpcoming ? "upcoming" : "empty";
          const Icon = status === "complete" ? Check : status === "rest" ? Moon : status === "upcoming" ? Circle : Minus;
          const detail = status === "complete" ? "workout complete"
            : status === "rest" ? "scheduled rest"
            : day.isUpcoming ? (day.schedule === "workout" ? "planned workout" : "upcoming")
            : day.isToday ? (day.schedule === "workout" ? "workout planned" : "no workout yet")
            : "no completed workout";
          return (
            <li key={day.key}>
              <time dateTime={day.key} aria-current={day.isToday ? "date" : undefined}>
                <span className="sr-only">
                  {fullDay.format(day.date)}, {day.isToday ? "today, " : day.isUpcoming ? "upcoming, " : ""}{detail}
                </span>
                <span aria-hidden="true">{day.isToday ? "Today" : shortDay.format(day.date)}</span>
                <span className="weekly-day-mark" data-status={status}>
                  <Icon size={14} strokeWidth={2.2} aria-hidden="true" />
                </span>
              </time>
            </li>
          );
        })}
      </ul>
      <p className="weekly-key">
        <span><Check size={13} aria-hidden="true" /> Workout</span>
        <span><Moon size={13} aria-hidden="true" /> Rest</span>
        <span><Circle size={13} aria-hidden="true" /> Upcoming</span>
      </p>
    </section>
  );
}
