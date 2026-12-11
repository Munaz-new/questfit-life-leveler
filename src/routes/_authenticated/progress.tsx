import { HunterHub, isHunterHubView, type HunterHubView } from "@/components/leveluplife/HunterHub";
import { recordedDateLabel } from "@/lib/leveluplife/workoutActivity";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  skillXpRequired,
  type ProgressionReward,
  type SkillId,
} from "@/lib/leveluplife/progression";
import { MobileFrame, GlassCard, SectionTitle } from "@/components/leveluplife/Shell";
import { GymProgress } from "@/components/leveluplife/GymProgress";
import { StrengthTrends } from "@/components/leveluplife/StrengthTrends";

import { XPBar } from "@/components/leveluplife/XPBar";
import { HunterRankCard } from "@/components/leveluplife/HunterRankCard";
import { useApp } from "@/lib/leveluplife/store";
import { modeFor } from "@/lib/leveluplife/modes";
import * as Icons from "lucide-react";
import {
  Dumbbell,
  HeartPulse,
  Moon,
  Target,
  Sparkles,
  Wind,
  Brain,
  Camera,
  ChevronRight,
  ArrowUpRight,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/progress")({
  head: () => ({ meta: [{ title: "Progress — LevelUp Life" }] }),
  validateSearch: (search: Record<string, unknown>): { view?: HunterHubView } =>
    isHunterHubView(search.view) ? { view: search.view } : {},
  component: ProgressRoute,
});

function ProgressRoute() {
  const { view } = Route.useSearch();
  const { user } = Route.useRouteContext();
  return view ? <HunterHub view={view} scope={user?.id ?? "guest"} /> : <ProgressPage />;
}

const STAT_META = [
  {
    key: "strength",
    label: "Strength",
    Icon: Dumbbell,
    purpose: "Recognizes completed resistance training.",
    requirements:
      "Earn 1 point per qualifying workout with a completed resistance exercise and a working set.",
  },
  {
    key: "stamina",
    label: "Stamina",
    Icon: HeartPulse,
    purpose: "Recognizes time spent on endurance activities.",
    requirements:
      "Earn 1 point per qualifying workout with completed cardio or per daily walk mission.",
  },
  {
    key: "recovery",
    label: "Recovery",
    Icon: Moon,
    purpose: "Recognizes habits that make space for rest and recovery.",
    requirements:
      "Earn 1 point for each daily sleep log, six-glass hydration mission, Hydrate quest, or quiet break (hydration counts once across both entry points), and 1 per qualifying workout with a recovery exercise.",
  },
  {
    key: "discipline",
    label: "Discipline",
    Icon: Target,
    purpose: "Recognizes showing up and following your training plan.",
    requirements:
      "Earn 1 point for the first qualifying workout on a day. Earn 1 extra point for completing the assigned Workout Plans routine that day.",
  },
  {
    key: "vitality",
    label: "Vitality",
    Icon: Sparkles,
    purpose: "Recognizes regular wellness logging.",
    requirements:
      "Earn 1 point for a saved sleep log of more than 0 and up to 24 hours, and 1 for reaching six glasses in Daily Coaching or completing the Hydrate quest. Each habit counts once per day.",
  },
  {
    key: "flexibility",
    label: "Flexibility",
    Icon: Wind,
    purpose: "Recognizes completed mobility and stretching activities.",
    requirements:
      "Earn 1 point per qualifying workout with mobility or stretching, or for each daily mobility or posture reset.",
  },
  {
    key: "focus",
    label: "Focus",
    Icon: Brain,
    purpose: "Recognizes completed blocks of focused time.",
    requirements: "Earn 1 point when a Daily Coaching focus timer finishes, once per day.",
  },
] as const;

const SKILL_PURPOSE: Record<SkillId, string> = {
  posture: "Tracks completed posture and upper-body mobility activities.",
  endurance: "Tracks completed walking and cardio activities.",
  discipline: "Tracks completed training days and planned workouts.",
  flex: "Tracks completed mobility and stretching activities.",
};

const SKILL_REQUIREMENTS: Record<SkillId, string> = {
  posture:
    "Earn 6 XP from the daily posture reset or 8 XP per qualifying workout with upper-body posture mobility targeting the neck, wrists or thoracic spine.",
  endurance:
    "Earn 8 XP from the daily walk or 8 XP per qualifying workout with a completed cardio exercise.",
  discipline:
    "Earn 8 XP for the first qualifying workout each day and 8 extra XP for completing the assigned Workout Plans routine that day.",
  flex: "Earn 8 XP from the daily mobility reset or 8 XP per qualifying workout with mobility or stretching.",
};

const WORKOUT_REQUIREMENT =
  "QuestFit workouts qualify at 70% completion with at least one completed main exercise. Gym Studio workouts qualify with a recorded working set for a recognized exercise.";

type Activity = {
  label: string;
  to: "/workout" | "/workout/routines" | "/daily-coaching" | "/body";
  search?:
    | { protocol: "strength_focus" | "recovery_restart" | "posture_reset" | "mobility_only" }
    | { activity: "walk" | "focus" }
    | { entry: "sleep" };
};

const ATTRIBUTE_ACTIVITY: Record<(typeof STAT_META)[number]["key"], Activity> = {
  strength: {
    label: "Start resistance training",
    to: "/workout",
    search: { protocol: "strength_focus" },
  },
  stamina: {
    label: "Open endurance activities",
    to: "/daily-coaching",
    search: { activity: "walk" },
  },
  recovery: {
    label: "Start a recovery session",
    to: "/workout",
    search: { protocol: "recovery_restart" },
  },
  discipline: { label: "Open scheduled workouts", to: "/workout/routines" },
  vitality: { label: "Log a wellness habit", to: "/body", search: { entry: "sleep" } },
  flexibility: {
    label: "Start a mobility session",
    to: "/workout",
    search: { protocol: "mobility_only" },
  },
  focus: { label: "Open the focus timer", to: "/daily-coaching", search: { activity: "focus" } },
};

const SKILL_ACTIVITY: Record<SkillId, Activity> = {
  posture: {
    label: "Start posture exercises",
    to: "/workout",
    search: { protocol: "posture_reset" },
  },
  endurance: {
    label: "Open endurance activities",
    to: "/daily-coaching",
    search: { activity: "walk" },
  },
  discipline: { label: "Open workout plans", to: "/workout/routines" },
  flex: {
    label: "Start mobility exercises",
    to: "/workout",
    search: { protocol: "mobility_only" },
  },
};

function ProgressDetails({
  children,
  title,
  purpose,
  Icon,
  score,
  xp,
  requiredXp,
  requirements,
  workout,
  rewards,
  amount,
  unit,
  activity,
}: {
  children: ReactNode;
  title: string;
  purpose: string;
  Icon: typeof Sparkles;
  score: number;
  xp?: number;
  requiredXp?: number;
  requirements: string;
  workout: boolean;
  rewards: ProgressionReward[];
  amount: (reward: ProgressionReward) => number | undefined;
  unit: "pt" | "XP";
  activity: Activity;
}) {
  const history = rewards.flatMap((reward) => {
    const gain = amount(reward);
    return gain ? [{ ...reward, gain }] : [];
  });
  const recorded = history.reduce((total, reward) => total + reward.gain, 0);
  const recent = history.slice(0, 5);
  const progress = requiredXp && xp !== undefined ? Math.min(100, (xp / requiredXp) * 100) : 0;
  const earlierPoints = unit === "pt" ? Math.max(0, score - recorded) : 0;

  return (
    <Dialog>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-h-[min(85dvh,680px)] w-[calc(100%-2rem)] max-w-md gap-0 overflow-y-auto rounded-2xl border-border bg-card p-0 text-card-foreground shadow-xl data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none [&>button]:right-2 [&>button]:top-2 [&>button]:grid [&>button]:size-11 [&>button]:place-items-center [&>button]:text-foreground [&>button]:focus-visible:ring-2 [&>button]:focus-visible:ring-ring">
        <div className="space-y-4 p-5 pt-6">
          <div className="flex items-start gap-3 pr-8">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <Icon className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <DialogTitle className="text-lg leading-tight">{title}</DialogTitle>
              <DialogDescription className="mt-1 text-sm leading-snug">{purpose}</DialogDescription>
            </div>
          </div>
          <div className="rounded-2xl bg-secondary p-4">
            <p className="text-3xl font-semibold leading-none tabular-nums">
              {unit === "pt" ? score : `Level ${score}`}
              {unit === "pt" && (
                <span className="ml-1 text-sm font-normal text-muted-foreground">points</span>
              )}
            </p>
            {unit === "pt" ? (
              <p className="mt-2 text-xs text-muted-foreground">
                {earlierPoints} starting or earlier points · +{recorded} from recorded rewards
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                <div className="flex justify-between gap-2 text-xs tabular-nums text-muted-foreground">
                  <span>
                    {xp} / {requiredXp} XP
                  </span>
                  <span>{Math.max(0, (requiredXp ?? 0) - (xp ?? 0))} XP to next level</span>
                </div>
                <div
                  role="progressbar"
                  aria-label={`${title} level progress`}
                  aria-valuenow={xp}
                  aria-valuemin={0}
                  aria-valuemax={requiredXp}
                  className="h-1.5 overflow-hidden rounded-full bg-background"
                >
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-xs text-muted-foreground">+{recorded} XP in recorded rewards</p>
              </div>
            )}
          </div>
          <Link
            to={activity.to}
            search={activity.search ?? {}}
            className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
          >
            {activity.label}
            <ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />
          </Link>
          <p className="text-xs leading-snug text-muted-foreground">
            Gamified fitness scores based on logged activities. Not medical measurements.
          </p>
        </div>
        <div className="border-t border-border px-5 py-4">
          <h3 className="text-sm font-semibold">Recent rewards</h3>
          {recent.length ? (
            <ul className="mt-1 divide-y divide-border">
              {recent.map(({ id, date, label, gain }) => (
                <li key={id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0 break-words">
                    <p>{label}</p>
                    <time dateTime={date} className="text-xs text-muted-foreground">
                      {recordedDateLabel(date, "d MMM yyyy")}
                    </time>
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums text-primary">
                    +{gain} {unit}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              No rewards recorded yet. Complete a recommended activity to start your history.
            </p>
          )}
          {history.length > recent.length && (
            <p className="mt-1 text-xs text-muted-foreground">
              Showing the latest {recent.length} of {history.length} recorded rewards.
            </p>
          )}
        </div>
        <details className="border-t border-border px-5 py-4 text-sm">
          <summary className="min-h-11 cursor-pointer py-3 font-medium focus-visible:outline-2 focus-visible:outline-ring">
            How rewards work
          </summary>
          <p className="mt-2 leading-relaxed text-muted-foreground">{requirements}</p>
          {workout && (
            <p className="mt-2 leading-relaxed text-muted-foreground">{WORKOUT_REQUIREMENT}</p>
          )}
        </details>
      </DialogContent>
    </Dialog>
  );
}

function ProgressPage() {
  const navigate = useNavigate();
  const { state, progressPct, xpForNextLevel, dailyWorkoutXp, specialXpThisWeek } = useApp();
  useEffect(() => {
    if (!state.onboarded) navigate({ to: "/auth" });
  }, [state.onboarded, navigate]);

  const mode = modeFor(state.profile);
  const lex = mode.lexicon;
  const rewards = Object.values(state.progressionRewards ?? {})
    .reverse()
    .sort((first, second) => second.date.localeCompare(first.date));

  return (
    <MobileFrame gym withNav>
      <h1 className="mb-5 text-center text-xl font-bold">Progress</h1>
      <Link to="/progress" search={{ view: "gate" }} className="mb-5 flex min-h-11 items-center justify-between rounded-xl border border-border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring">
        Hunter Hub <ChevronRight size={16} aria-hidden="true" />
      </Link>
      <GymProgress sessions={state.workoutHistory} />

      {/* Hero level card */}
      {mode.id === "hunter" ? <HunterRankCard level={state.level} xp={state.xp} xpForNextLevel={xpForNextLevel} promotions={state.hunterPromotions} rewards={state.hunterXpRewards} xpModel={state.hunterXpModel} dailyWorkoutXp={dailyWorkoutXp} specialXpThisWeek={specialXpThisWeek} className="mb-6" /> : <GlassCard glow className="mb-6 overflow-hidden">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
              {lex.level}
            </p>
            <p className="font-display text-5xl font-bold leading-none text-gradient">
              {lex.levelShort(state.level)}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              {mode.label} · {state.profile?.level ?? "beginner"}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{lex.xp}</p>
            <p className="font-display text-xl font-semibold">
              {state.xp}
              <span className="text-xs text-muted-foreground">/{xpForNextLevel}</span>
            </p>
            <p className="mt-1 text-[10px] text-muted-foreground">{progressPct}% to next</p>
          </div>
        </div>
        <XPBar pct={progressPct} className="mt-4" />
      </GlassCard>}

      {/* Progress Mirror entry */}
      <button
        onClick={() => navigate({ to: "/progress-mirror" })}
        className="glass mb-6 flex w-full items-center gap-3 rounded-2xl border border-white/10 p-4 text-left transition hover:border-white/20"
      >
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-rare shadow-rare">
          <Camera className="h-5 w-5 text-white" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Progress Mirror</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            See your visual transformation — private to you
          </p>
        </div>
        <ChevronRight className="h-4 w-4 text-muted-foreground" />
      </button>

      <StrengthTrends sessions={state.workoutHistory} />
      <Link className="desk-row mb-5" to="/history">
        Workout history <ChevronRight />
      </Link>

      <SectionTitle>Attributes</SectionTitle>
      <p className="mb-3 text-sm text-muted-foreground">
        Game points earned from recorded activities.
      </p>
      <div className="grid grid-cols-2 gap-2.5">
        {STAT_META.map(({ key, label, Icon, purpose, requirements }) => {
          const score = state.stats[key];
          return (
            <ProgressDetails
              key={key}
              title={label}
              purpose={purpose}
              Icon={Icon}
              score={score}
              activity={ATTRIBUTE_ACTIVITY[key]}
              requirements={requirements}
              workout={key !== "vitality" && key !== "focus"}
              rewards={rewards}
              amount={(reward) => reward.points?.[key]}
              unit="pt"
            >
              <button
                type="button"
                className="gym-panel flex min-h-11 items-center gap-2 p-3.5 text-left focus-visible:outline-2 focus-visible:outline-ring"
              >
                <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-xs font-semibold text-muted-foreground">
                    {label}
                  </span>
                  <span className="block text-xl font-semibold tabular-nums">{score}</span>
                </span>
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </button>
            </ProgressDetails>
          );
        })}
      </div>

      <SectionTitle>Skills</SectionTitle>
      <div className="gym-panel divide-y divide-border px-4">
        {state.skills.map((skill) => {
          const Icon =
            (Icons as unknown as Record<string, typeof Sparkles>)[skill.icon] ?? Sparkles;
          const required = skillXpRequired(skill.level);
          const pct = Math.min(100, (skill.xp / required) * 100);
          const id = skill.id as SkillId;
          return (
            <ProgressDetails
              key={id}
              title={skill.name}
              purpose={SKILL_PURPOSE[id] ?? skill.description}
              Icon={Icon}
              score={skill.level}
              xp={skill.xp}
              requiredXp={required}
              activity={SKILL_ACTIVITY[id]}
              requirements={`${SKILL_REQUIREMENTS[id] ?? ""} Reach ${required} XP for level ${skill.level + 1}. Extra XP carries forward.`}
              workout
              rewards={rewards}
              amount={(reward) => reward.skillXp?.[id]}
              unit="XP"
            >
              <button
                type="button"
                className="flex min-h-11 w-full items-center gap-3 py-3 text-left focus-visible:outline-2 focus-visible:outline-ring"
              >
                <Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm">
                    <span className="font-semibold">{skill.name}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      Lv. {skill.level} · {skill.xp}/{required} XP
                    </span>
                  </span>
                  <span
                    className="mt-2 block h-1.5 overflow-hidden rounded-full bg-secondary"
                    aria-hidden="true"
                  >
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{ width: `${pct}%` }}
                    />
                  </span>
                </span>
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </button>
            </ProgressDetails>
          );
        })}
      </div>
    </MobileFrame>
  );
}
