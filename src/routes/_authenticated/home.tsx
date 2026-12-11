import { HunterGateDashboardCard } from "@/components/leveluplife/HunterGateCard";
import { visibleGateOffer } from "@/lib/leveluplife/hunterGate";
import { muscleLabel } from "@/lib/leveluplife/exercises/muscleLabel";
import { createFileRoute, Link, Navigate, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  BicepsFlexed,
  BookOpen,
  CalendarDays,
  ChartNoAxesColumn,
  History,
  Medal,
  NotebookPen,
  Ruler,
  Scale,
  Settings,
  Utensils,
  Camera,
  ClipboardList,
  Dumbbell,
} from "lucide-react";
import { MobileFrame } from "@/components/leveluplife/Shell";
import { useApp } from "@/lib/leveluplife/store";
import { exerciseById } from "@/lib/leveluplife/exercises/library";
import { gymManeArtUrl } from "@/lib/leveluplife/exercises/gymmaneArt";
import { WeeklyWorkoutActivity } from "@/components/leveluplife/WeeklyWorkoutActivity";
import { StreakIndicator } from "@/components/leveluplife/StreakIndicator";
import { modeFor } from "@/lib/leveluplife/modes";
import { readStudioWorkouts, studioStorageKey } from "@/lib/leveluplife/studioProgression";
import { recommendWorkouts, trainingPreferences } from "@/lib/leveluplife/workoutRecommendation";
import { workoutDateKey } from "@/lib/leveluplife/workoutActivity";
import type { FitnessLevel, TrainingPreferences } from "@/lib/leveluplife/types";
import trainingPhoto from "@/assets/exercise-library/push_bw/step-0.webp";

export const Route = createFileRoute("/_authenticated/home")({
  component: Dashboard,
  head: () => ({ meta: [{ title: "Training dashboard — QuestFit" }] }),
});

const tracking = [
  { label: "Weight tracking", to: "/body", search: { entry: "weight" }, Icon: Scale },
  { label: "Body measurements", to: "/body", search: { entry: "measurements" }, Icon: Ruler },
  { label: "Workout history", to: "/history", Icon: History },
  { label: "Progress tracking", to: "/progress", Icon: ChartNoAxesColumn },
] as const;
const tools = [
  { label: "Daily coaching", to: "/daily-coaching", Icon: ClipboardList },
  { label: "Nutrition diary", to: "/nutrition", Icon: Utensils },
  { label: "Journal", to: "/journal", Icon: NotebookPen },
  { label: "Achievements", to: "/progress-mirror", search: { tab: "achievements" }, Icon: Medal },
  { label: "Progress Mirror", to: "/progress-mirror", Icon: Camera },
] as const;
const headerDate = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
});

function Dashboard() {
  const {
    state,
    savedGate,
    gateNow,
    workoutActivity,
    startMission,
    setTrainingPreferences,
    setExperienceLevel,
  } = useApp();
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const [showAlternatives, setShowAlternatives] = useState(false);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const today = workoutDateKey(workoutActivity.today);
  const studio = useMemo(() => {
    const scope = user?.id ?? "guest";
    try { return readStudioWorkouts(localStorage.getItem(studioStorageKey(scope)), scope); } catch { return []; }
  }, [state.workoutHistory, workoutActivity.today, user?.id]);
  const recommendations = useMemo(() => state.activeSession ? [] :
    recommendWorkouts(state, workoutActivity, studio, today), [state, workoutActivity, today, studio]);
  const preferred = trainingPreferences(state, today);
  const recommendation = recommendations.find(item => item.id === chosenId) ?? recommendations[0];
  const changePreference = (update: Partial<TrainingPreferences>) => { setChosenId(null); setTrainingPreferences({ ...preferred, ...update, updatedOn: today }); };
  if (!state.onboarded) return <Navigate to="/auth" replace />;
  const session = state.activeSession;
  const activeGateOffer = visibleGateOffer(savedGate, gateNow, state.hunterSession ?? session);
  const index = session
    ? Math.min(session.cursor + Number(session.inRest), session.order.length - 1)
    : 0;
  const move = session && exerciseById(session.order[index]);
  const artwork = (move || recommendation?.session.main[0]) && gymManeArtUrl((move || recommendation!.session.main[0]).id);
  const muscles = [...new Set(session?.session.main.flatMap(({ id }) =>
    exerciseById(id)?.primaryMuscles ?? [],
  ))];
  const regularWorkoutTools = !session && recommendation ? (
    <div className="desk-recommendation-tools">
      {recommendation.progressionTip && <p className="text-sm text-muted-foreground">{recommendation.progressionTip} You decide whether to use this suggestion.</p>}
      <button type="button" className="min-h-11 text-sm font-semibold text-[var(--accent-text)] underline underline-offset-4" aria-expanded={showAlternatives} onClick={() => setShowAlternatives(value => !value)}>{showAlternatives ? "Hide alternatives & preferences" : "View alternative workouts & preferences"}</button>
      {showAlternatives && <div className="space-y-3 border-t border-border pt-3">
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-xs text-muted-foreground">Fitness experience
            <select className="quest-select mt-1 w-full capitalize" value={state.profile?.level ?? "beginner"} onChange={event => setExperienceLevel(event.target.value as FitnessLevel)}>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </label>
          <label className="text-xs text-muted-foreground">Available time
            <select className="quest-select mt-1 w-full" value={preferred.durationMin} onChange={event => changePreference({ durationMin: Number(event.target.value) as TrainingPreferences["durationMin"] })}>{[5, 10, 20, 30, 40].map(minutes => <option key={minutes} value={minutes}>{minutes} minutes</option>)}</select>
          </label>
          <label className="text-xs text-muted-foreground">Training focus
            <select className="quest-select mt-1 w-full" value={preferred.focus} onChange={event => changePreference({ focus: event.target.value as TrainingPreferences["focus"] })}>
              <option value="balanced">Balanced</option><option value="strength">Strength</option><option value="endurance">Endurance</option><option value="mobility">Mobility</option>
            </select>
          </label>
        </div>
        <p className="text-xs text-muted-foreground">Fitness experience controls workout difficulty independently of your Hunter Rank or player level. Recent muscle use is based on recorded exercises, not a medical recovery measure.</p>
        {recommendations.filter(item => item.id !== recommendation.id).map(item => <button key={item.id} type="button" className="flex min-h-11 w-full items-center justify-between gap-3 border-b border-border py-2 text-left text-sm" onClick={() => { setChosenId(item.id); setShowAlternatives(false); }}><span><strong className="block">{item.name}</strong><span className="text-xs text-muted-foreground">{item.reason}</span></span><span className="shrink-0 text-xs text-muted-foreground">{item.durationMin}m</span></button>)}
      </div>}
    </div>
  ) : null;
  const regularWorkoutCard = (
    <section className="desk-session">
      {artwork ? (
        <img className="desk-motion" src={artwork} alt="" />
      ) : (
        <img src={trainingPhoto} alt="" fetchPriority="high" />
      )}
      <div className="desk-session-copy">
        <p>{session ? `Exercise ${index + 1} of ${session.order.length}` : "Today’s workout"}</p>
        <h2>{session?.session.protocolName || recommendation?.name || "Guided session"}</h2>
        {session ? session.session.durationMin > 0 && <p>About {session.session.durationMin} min</p> : recommendation && <p>About {recommendation.durationMin} min · {recommendation.exerciseCount} exercises</p>}
        {(session ? muscles : recommendation?.muscles ?? []).length > 0 && <p>{(session ? muscles : recommendation?.muscles ?? []).map(muscleLabel).join(", ")}</p>}
        {move && <p>Next up: {move.name}</p>}
        {!session && recommendation && <p className="desk-reason">{recommendation.reason}</p>}
        {session ? <Link className="desk-start" to="/workout/play">Resume workout <ArrowUpRight size={18} /></Link> :
          recommendation ? <button className="desk-start" type="button" onClick={() => { startMission(recommendation.session); navigate({ to: "/workout/play" }); }}>Start workout <ArrowUpRight size={18} /></button> :
            <Link className="desk-start" to="/workout">Choose workout <ArrowUpRight size={18} /></Link>}
      </div>
    </section>
  );
  return (
    <MobileFrame
      withNav
      header={
        <header className="home-mast">
          <strong>{headerDate.format(workoutActivity.today)}</strong>
          <Link to="/profile" hash="motivation">{modeFor(state.profile).label}</Link>
          <Link to="/profile" aria-label="Settings"><Settings size={20} /></Link>
        </header>
      }
    >
      <div className="training-desk">
        <header className="desk-title"><h1>Training</h1><StreakIndicator activity={workoutActivity} /></header>
        {regularWorkoutCard}
        {savedGate && activeGateOffer && (
          <HunterGateDashboardCard gate={savedGate} offer={activeGateOffer} />
        )}
        {regularWorkoutTools}
        <WeeklyWorkoutActivity activity={workoutActivity} />
        <nav className="desk-grid" aria-label="Training">
          <Link to="/gym-studio"><Dumbbell />Gym Studio</Link>
          <Link to="/workout/routines">
            <CalendarDays />
            Workout plans
          </Link>
          <Link to="/workout/routines" hash="muscles"><BicepsFlexed />Train by muscle</Link>
          <Link to="/exercises">
            <BookOpen />
            Exercise library
          </Link>
        </nav>
        <section>
          <h2>Track your progress</h2>
          <div className="desk-grid">
            {tracking.map(({ label, to, Icon, ...rest }) => (
              <Link key={label} to={to} {...rest}>
                <Icon />
                {label}
              </Link>
            ))}
          </div>
        </section>
        <section>
          <h2>Training tools</h2>
          <div className="desk-grid">
            {tools.map(({ label, to, Icon, ...rest }) => (
              <Link key={label} to={to} {...rest}>
                <Icon />
                {label}
              </Link>
            ))}
          </div>
        </section>
      </div>
    </MobileFrame>
  );
}
