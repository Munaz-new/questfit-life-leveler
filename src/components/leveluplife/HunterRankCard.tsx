import { Check, ChevronRight, LockKeyhole, Medal } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { hunterProgress, hunterRankMilestones, xpUntilHunterRank } from "@/lib/leveluplife/hunterRanks";

const formatXp = (value: number) => new Intl.NumberFormat().format(value);

export function HunterRankCard({ level, xp, xpForNextLevel, className = "" }: {
  level: number;
  xp: number;
  xpForNextLevel: number;
  className?: string;
}) {
  const { rank, next } = hunterProgress(level);
  const nextLevelXp = Math.max(0, xpForNextLevel - xp);
  const nextRankXp = xpUntilHunterRank(level, xp);
  const progress = Math.min(100, Math.max(0, xp / xpForNextLevel * 100));

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className={`glass w-full rounded-[var(--radius)] p-5 text-left shadow-glow transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none ${className}`} aria-label={`Hunter Rank ${rank}, player level ${level}. View rank details`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Hunter Rank</p>
              <p className="font-display text-4xl font-bold leading-none text-foreground">Rank {rank}</p>
            </div>
            <div className="flex items-center gap-2 text-right">
              <div>
                <p className="text-[10px] uppercase tracking-[0.15em] text-muted-foreground">Player level</p>
                <p className="font-display text-xl font-semibold text-foreground">{level}</p>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
          </div>
          <div className="mt-4 flex justify-between gap-2 text-xs">
            <span className="font-semibold text-foreground">{formatXp(xp)} / {formatXp(xpForNextLevel)} XP <span className="font-normal text-muted-foreground">this level</span></span>
            <span className="text-muted-foreground">{formatXp(nextLevelXp)} XP left</span>
          </div>
          <div role="progressbar" aria-label="Player level XP" aria-valuemin={0} aria-valuemax={xpForNextLevel} aria-valuenow={xp} className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
            <div className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            {next ? `Next rank: ${next.rank} at player level ${next.level}` : "Highest Hunter Rank reached"}
          </p>
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[min(85dvh,680px)] w-[calc(100%-2rem)] max-w-md gap-0 overflow-y-auto rounded-2xl border-border bg-card p-5 pr-16 text-card-foreground shadow-xl motion-reduce:animate-none">
        <div className="flex items-center gap-2">
          <Medal className="h-5 w-5 text-primary" aria-hidden="true" />
          <DialogTitle>Hunter Rank {rank}</DialogTitle>
        </div>
        <DialogDescription className="mt-1">Player level {level} · {formatXp(xp)} / {formatXp(xpForNextLevel)} XP this level</DialogDescription>
        <div className="mt-4 rounded-xl bg-secondary p-3 text-sm">
          <p className="font-semibold text-secondary-foreground">{formatXp(nextLevelXp)} XP to player level {level + 1}</p>
          <p className="mt-1 text-muted-foreground">
            {next && nextRankXp !== null
              ? `Rank ${next.rank} unlocks at level ${next.level} · ${formatXp(nextRankXp)} XP remaining`
              : "Rank S is the highest Hunter Rank. Player levels can still increase."}
          </p>
        </div>
        <h3 className="mt-5 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Rank milestones</h3>
        <ol className="mt-2 divide-y divide-border">
          {hunterRankMilestones.map(milestone => {
            const status = milestone.rank === rank ? "Current" : milestone.level < level ? "Completed" : "Locked";
            return (
              <li key={milestone.rank} className="flex min-h-11 items-center gap-3 py-2 text-sm">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground" aria-hidden="true">
                  {status === "Completed" ? <Check className="h-4 w-4" /> : status === "Locked" ? <LockKeyhole className="h-3.5 w-3.5" /> : <Medal className="h-4 w-4 text-primary" />}
                </span>
                <span className="flex-1 font-semibold">Rank {milestone.rank}</span>
                <span className="text-xs text-muted-foreground">Level {milestone.level} · {status}</span>
              </li>
            );
          })}
        </ol>
      </DialogContent>
    </Dialog>
  );
}
