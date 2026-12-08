import { useEffect, useState } from "react";
import { Flame } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { getWorkoutActivity } from "@/lib/leveluplife/workoutActivity";

const milestones = [7, 30, 100];
let lastSeenStreak: number | null = null;

export function StreakIndicator({ activity }: { activity: ReturnType<typeof getWorkoutActivity> }) {
  const { streak, longestStreak, workoutDays, plannedDays, completedPlannedDays } = activity;
  const [celebrating, setCelebrating] = useState(false);
  const milestone = milestones.filter((day) => streak >= day).at(-1) ?? 0;
  const nextMilestone = milestones.find((day) => day > streak);

  useEffect(() => {
    if (lastSeenStreak !== null && streak > lastSeenStreak) setCelebrating(true);
    lastSeenStreak = streak;
    if (!celebrating) return;
    const timeout = window.setTimeout(() => setCelebrating(false), 600);
    return () => window.clearTimeout(timeout);
  }, [streak, celebrating]);

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={`${streak} ${streak === 1 ? "day" : "days"} streak. View streak details`}
          className="streak-indicator"
          data-active={streak > 0}
          data-milestone={milestone}
        >
          <Flame
            className={celebrating ? "streak-flame streak-flame-rise" : "streak-flame"}
            size={22}
            fill="currentColor"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span className="streak-count" aria-hidden="true">
            {streak}
          </span>
          <span className="streak-caption" aria-hidden="true">
            {streak === 1 ? "day" : "days"}
            <br />
            streak
          </span>
        </button>
      </DialogTrigger>
      <DialogContent className="w-[calc(100%-2rem)] max-w-sm gap-4 rounded-2xl border-border bg-card p-5 pr-14 text-card-foreground">
        <div className="flex items-center gap-3">
          <Flame
            size={25}
            className={streak > 0 ? "text-[#ff9500]" : "text-muted-foreground"}
            fill="currentColor"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <div>
            <DialogTitle className="text-lg">Training streak</DialogTitle>
            <DialogDescription>Built from completed QuestFit workouts.</DialogDescription>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl bg-secondary p-3">
            <p className="text-muted-foreground">Current</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">
              {streak} {streak === 1 ? "day" : "days"}
            </p>
          </div>
          <div className="rounded-xl bg-secondary p-3">
            <p className="text-muted-foreground">Longest recorded</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">
              {longestStreak} {longestStreak === 1 ? "day" : "days"}
            </p>
          </div>
        </div>
        <div className="text-sm">
          <p className="font-semibold">This week</p>
          <p className="mt-1 text-muted-foreground">
            {workoutDays} workout {workoutDays === 1 ? "day" : "days"}
            {plannedDays > 0 && ` · ${completedPlannedDays} of ${plannedDays} planned workouts`}
          </p>
        </div>
        <p className="text-sm">
          {nextMilestone
            ? `${nextMilestone - streak} ${nextMilestone - streak === 1 ? "day" : "days"} until the ${nextMilestone}-day milestone`
            : "100-day milestone reached"}
        </p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Scheduled rest days protect your streak. An unscheduled missed day breaks it. Only
          qualifying completed workouts count, once per day.
        </p>
      </DialogContent>
    </Dialog>
  );
}
