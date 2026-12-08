import { muscleLabel } from "@/lib/leveluplife/exercises/muscleLabel";
import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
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
  const { state, workoutActivity } = useApp();
  if (!state.onboarded) return <Navigate to="/auth" replace />;
  const session = state.activeSession;
  const index = session
    ? Math.min(session.cursor + Number(session.inRest), session.order.length - 1)
    : 0;
  const move = session && exerciseById(session.order[index]);
  const artwork = move && gymManeArtUrl(move.id);
  const muscles = [...new Set(session?.session.main.flatMap(({ id }) =>
    exerciseById(id)?.primaryMuscles ?? [],
  ))];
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
        <section className="desk-session">
          {artwork ? (
            <img className="desk-motion" src={artwork} alt="" />
          ) : (
            <img src={trainingPhoto} alt="" fetchPriority="high" />
          )}
          <div>
            <p>{session ? `Exercise ${index + 1} of ${session.order.length}` : "Guided session"}</p>
            <h2>{session?.session.protocolName || "Today’s workout"}</h2>
            {session && session.session.durationMin > 0 && <p>About {session.session.durationMin} min</p>}
            {muscles.length > 0 && <p>{muscles.map(muscleLabel).join(", ")}</p>}
            {move && <p>Next up: {move.name}</p>}
            <Link className="desk-start" to={session ? "/workout/play" : "/workout"}>
              {session ? "Resume workout" : "Start workout"} <ArrowUpRight size={18} />
            </Link>
          </div>
        </section>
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
