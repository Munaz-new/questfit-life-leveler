import { SPECIAL_XP_WEEKLY_LIMIT, UNCERTAIN_WORKOUT_XP, WORKOUT_XP_LIMIT, type workoutXpAllowance } from "@/lib/leveluplife/hunterXp";
import { recordedDateLabel } from "@/lib/leveluplife/workoutActivity";
import { Check, ChevronRight, LockKeyhole } from "lucide-react";
import { useState } from "react";
import { HunterRankEmblem } from "./HunterRankEmblem";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { hunterProgress, hunterRankMilestones, xpUntilHunterRank, type HunterPromotion } from "@/lib/leveluplife/hunterRanks";
import type { AppState } from "@/lib/leveluplife/types";

const formatXp = (value: number) => new Intl.NumberFormat().format(value);

export function HunterRankCard({ level, xp, xpForNextLevel, promotions = [], rewards = {}, xpModel, dailyWorkoutXp, specialXpThisWeek, className = "" }: {
  level: number;
  xp: number;
  xpForNextLevel: number;
  promotions?: HunterPromotion[];
  rewards?: AppState["hunterXpRewards"];
  xpModel?: AppState["hunterXpModel"];
  dailyWorkoutXp: ReturnType<typeof workoutXpAllowance>;
  specialXpThisWeek: number;
  className?: string;
}) {
  const { rank, next } = hunterProgress(level);
  const current = hunterRankMilestones.find(milestone => milestone.rank === rank)!;
  const nextLevelXp = Math.max(0, xpForNextLevel - xp);
  const nextRankXp = xpUntilHunterRank(level, xp, xpForNextLevel);
  const progress = Math.min(100, Math.max(0, xp / xpForNextLevel * 100));
  const rankProgress = next
    ? Math.min(100, Math.max(0, (level - current.level) / (next.level - current.level) * 100))
    : 100;
  const [showAllRewards, setShowAllRewards] = useState(false);
  const allRewards = Object.values(rewards ?? {}).sort((a, b) => b.date.localeCompare(a.date));
  const recentRewards = showAllRewards ? allRewards : allRewards.slice(0, 8);

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className={`glass w-full rounded-[var(--radius)] p-5 text-left shadow-glow transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none ${className}`} aria-label={`Hunter Rank ${rank}, player level ${level}. View rank details`}>
          <div className="flex items-center gap-3">
            <HunterRankEmblem rank={rank} size={52} />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Hunter Rank</p>
              <p className="font-display text-3xl font-bold leading-none text-foreground">Rank {rank}</p>
              <p className="mt-1 text-xs text-muted-foreground">{current.title}</p>
            </div>
            <div className="text-right">
              <div>
                <p className="text-[10px] uppercase tracking-[0.15em] text-muted-foreground">Player level</p>
                <p className="font-display text-xl font-semibold text-foreground">{level}</p>
              </div>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap justify-between gap-x-2 text-xs">
            <span className="font-semibold text-foreground">Level XP · {formatXp(xp)} / {formatXp(xpForNextLevel)}</span>
            <span className="text-muted-foreground">{formatXp(nextLevelXp)} XP to level {level + 1}</span>
          </div>
          <div role="progressbar" aria-label="Player level XP" aria-valuemin={0} aria-valuemax={xpForNextLevel} aria-valuenow={xp} className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
            <div className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${progress}%` }} />
          </div>
          <div className="mt-3 flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">{next && nextRankXp !== null ? `Next rank ${next.rank} · level ${next.level} · ${formatXp(nextRankXp)} XP away` : "Highest Hunter Rank reached"}</span>
            <span className="inline-flex shrink-0 items-center font-semibold text-foreground">View ranks <ChevronRight className="h-4 w-4" aria-hidden="true" /></span>
          </div>
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[min(85dvh,680px)] w-[calc(100%-2rem)] max-w-md gap-0 overflow-y-auto rounded-2xl border-border bg-card p-5 pr-16 text-card-foreground shadow-xl motion-reduce:animate-none">
        <div className="flex items-center gap-3">
          <HunterRankEmblem rank={rank} size={48} />
          <div>
            <DialogTitle>Rank {rank} · {current.title}</DialogTitle>
            <DialogDescription className="mt-1">Player level {level} · {formatXp(xp)} / {formatXp(xpForNextLevel)} level XP</DialogDescription>
          </div>
        </div>
        <div className="mt-4 rounded-xl bg-secondary p-3 text-sm">
          <p className="font-semibold text-secondary-foreground">{formatXp(nextLevelXp)} XP to player level {level + 1}</p>
          <p className="mt-1 text-muted-foreground">
            {next && nextRankXp !== null
              ? `Rank ${next.rank} unlocks at level ${next.level} · ${formatXp(nextRankXp)} XP remaining`
              : "Highest Hunter Rank reached. Player levels can still increase."}
          </p>
          {next && nextRankXp !== null && <div role="progressbar" aria-label={`Player levels completed toward Rank ${next.rank}`} aria-valuemin={current.level} aria-valuemax={next.level} aria-valuenow={level} className="mt-3 h-1.5 overflow-hidden rounded-full bg-border"><div className="h-full rounded-full bg-primary" style={{ width: `${rankProgress}%` }} /></div>}
        </div>
        <h3 className="mt-5 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Rank journey</h3>
        <ol className="mt-2 divide-y divide-border">
          {hunterRankMilestones.map(milestone => {
            const status = milestone.rank === rank ? "Current" : milestone.level < level ? "Unlocked" : "Locked";
            const concealed = level < 100 && milestone.level > 100;
            const recorded = promotions.find(promotion => promotion.to === milestone.rank);
            return (
              <li key={milestone.rank} className="flex min-h-14 items-center gap-2 py-2 text-sm">
                {concealed ? <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-secondary"><LockKeyhole className="h-4 w-4" aria-hidden="true" /></span> : <HunterRankEmblem rank={milestone.rank} size={34} />}
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{concealed ? "Unknown rank" : `Rank ${milestone.rank} · ${milestone.title}`}</span>
                  <span className="block text-xs text-muted-foreground">{concealed ? "Reach S to reveal" : `Level ${milestone.level}`}{recorded && !concealed ? ` · Promoted ${recordedDateLabel(recorded.date, "d MMM yyyy")}` : ""}</span>
                </span>
                <span className="flex items-center gap-1 text-xs text-muted-foreground">{status === "Unlocked" ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : status === "Locked" ? <LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" /> : null}{status}</span>
              </li>
            );
          })}
        </ol>
        <h3 className="mt-5 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Recent Hunter XP</h3>
        <dl className="mt-2 space-y-1 rounded-xl bg-secondary p-3 text-sm text-secondary-foreground">
          <div className="flex flex-wrap justify-between gap-x-2"><dt>Workout XP today{dailyWorkoutXp.uncertain ? " · recorded" : ""}</dt>
            <dd className="font-semibold">{formatXp(dailyWorkoutXp.earned)} / {WORKOUT_XP_LIMIT} XP</dd></div>
          <div className="flex flex-wrap justify-between gap-x-2"><dt>Remaining workout XP</dt>
            <dd>{dailyWorkoutXp.uncertain ? "On hold" : `${formatXp(dailyWorkoutXp.remaining)} XP`}</dd></div>
          <div className="flex flex-wrap justify-between gap-x-2"><dt>Special quest XP this week</dt>
            <dd className="font-semibold">{formatXp(specialXpThisWeek)} / {formatXp(SPECIAL_XP_WEEKLY_LIMIT)} XP</dd></div>
        </dl>
        {dailyWorkoutXp.uncertain && <p className="mt-2 text-sm text-muted-foreground">{UNCERTAIN_WORKOUT_XP}</p>}
        <p className="mt-2 text-xs text-muted-foreground">The workout limit is a cap. Follow your training and recovery plan.</p>
        {recentRewards.length ? <ol className="mt-2 divide-y divide-border">{recentRewards.map(reward => <li key={reward.id} className="flex items-center justify-between gap-3 py-2 text-xs"><span className="min-w-0"><span className="block truncate font-semibold text-foreground">{reward.label}</span><span className="text-muted-foreground">{recordedDateLabel(reward.date, "d MMM yyyy")}{reward.source === "special-quest" && " · Special quest"}</span></span><span className="shrink-0 font-semibold text-foreground">{reward.amount ? `+${formatXp(reward.amount)} XP` : "0 XP"}</span></li>)}</ol> : <p className="mt-2 text-xs text-muted-foreground">New XP awards will appear here. Earlier XP remains in your saved level and balance, without invented history.</p>}
        {allRewards.length > 8 && <button type="button" onClick={() => setShowAllRewards(value => !value)} className="mt-2 min-h-11 text-sm font-semibold text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">{showAllRewards ? "Show recent awards" : `Show all ${allRewards.length} awards`}</button>}
        <details className="mt-3 text-xs text-muted-foreground"><summary className="cursor-pointer font-semibold text-foreground">How Hunter XP works</summary><p className="mt-2">{xpModel === "legacy-current" ? "Your current level keeps its original XP requirement. Later levels use at most 700 XP. " : "Player levels use at most 700 XP each. "}Guided and Gym Studio workouts share a 160 XP daily limit. Gym Studio awards up to 80 XP per recorded session. Special quest XP counts toward the week of the offer. Rest days do not reduce XP.</p></details>
        <p className="mt-3 text-xs text-muted-foreground">Ranks reflect in-app XP, not a medical or fitness assessment. Earlier promotion dates appear only when recorded.</p>
      </DialogContent>
    </Dialog>
  );
}
