import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ChartNoAxesColumn,
  History,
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
  { label: "Progress photos", to: "/progress-mirror", Icon: Camera },

] as const;
function Dashboard() {
  const { state } = useApp();
  if (!state.onboarded) return <Navigate to="/auth" replace />;
  const session = state.activeSession;
  const index = session
    ? Math.min(session.cursor + Number(session.inRest), session.order.length - 1)
    : 0;
  const move = session && exerciseById(session.order[index]);
  return (
    <MobileFrame withNav>
      <div className="training-desk">
        <header className="desk-title">
          <h1>Training</h1>
          <Link to="/profile" aria-label="Settings">
            <Settings />
          </Link>
        </header>
        <section className="desk-session">
          {!session ? <img src={trainingPhoto} alt="" fetchPriority="high" /> : move && gymManeArtUrl(move.id) ? <img className="desk-motion" src={gymManeArtUrl(move.id)} alt={move.name} /> : null}
          <div>
            <p>{session ? `Exercise ${index + 1} of ${session.order.length}` : "Guided session"}</p>
            <h2>{move?.name || "Today’s workout"}</h2>
            <Link className="desk-start" to={session ? "/workout/play" : "/workout"}>
              {session ? "Resume workout" : "Start workout"} <ArrowUpRight size={18} />
            </Link>
          </div>
        </section>
        <nav className="training-actions" aria-label="Training">
          <Link to="/gym-studio"><Dumbbell />Gym Studio</Link>
          <Link to="/workout/routines">
            <CalendarDays />
            Workout plans
          </Link>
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
          {tools.map(({ label, to, Icon }) => (
            <Link className="desk-row" to={to} key={to}>
              <Icon />
              {label}
              <ArrowUpRight size={16} />
            </Link>
          ))}
        </section>
      </div>
    </MobileFrame>
  );
}
