import { createFileRoute, Link, Navigate, useNavigate, useSearch } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { lazy, Suspense, useMemo } from "react";
import { GateWorkoutPanel } from "@/components/leveluplife/HunterGateCard";
import {
  HunterActiveWorkoutScreen,
  HunterBrowseScreen,
  HunterExerciseDetailScreen,
} from "@/components/leveluplife/hunter/HunterWorkoutScreens";

const VisionCameraPrototype = lazy(() =>
  import("@/components/leveluplife/hunter/VisionCameraPrototype").then(mod => ({ default: mod.VisionCameraPrototype })),
);
import { MobileFrame } from "@/components/leveluplife/Shell";
import { activeGateStageId, describeGateAvailability, visibleGateOffer } from "@/lib/leveluplife/hunterGate";
import { useApp } from "@/lib/leveluplife/store";
import { readStudioWorkouts, studioStorageKey } from "@/lib/leveluplife/studioProgression";

type HunterScreen = "gate" | "browse" | "exercise" | "play" | "vision";

interface HunterSearch {
  screen?: HunterScreen;
  id?: string;
  from?: "gate" | "browse";
}

const VALID_SCREENS = new Set<HunterScreen>(["gate", "browse", "exercise", "play", "vision"]);

export const Route = createFileRoute("/_authenticated/hunter-workout")({
  head: () => ({ meta: [{ title: "Hunter’s Gate — QuestFit" }] }),
  validateSearch: (search: Record<string, unknown>): HunterSearch => ({
    screen: typeof search.screen === "string" && VALID_SCREENS.has(search.screen as HunterScreen)
      ? (search.screen as HunterScreen)
      : undefined,
    id: typeof search.id === "string" && search.id.trim() ? search.id : undefined,
    from: search.from === "browse" ? "browse" : search.from === "gate" ? "gate" : undefined,
  }),
  component: HunterWorkoutRoute,
});

function HunterWorkoutRoute() {
  const navigate = useNavigate();
  const search = useSearch({ from: "/_authenticated/hunter-workout" });
  const { user } = Route.useRouteContext();
  const { state, savedGate, gateNow, setHunterInstructor } = useApp();

  const studio = useMemo(() => {
    const scope = user?.id ?? "guest";
    try { return readStudioWorkouts(localStorage.getItem(studioStorageKey(scope)), scope); } catch { return []; }
  }, [user?.id]);

  if (!state.onboarded) return <Navigate to="/auth" replace />;

  const instructor = state.hunterInstructor ?? "human";
  const hunterSession = state.hunterSession;
  const offer = visibleGateOffer(savedGate, gateNow, hunterSession);
  const rank = offer?.category ?? "s";

  const activeScreen: HunterScreen =
    search.screen === "play" && hunterSession
      ? "play"
      : search.screen === "vision"
        ? "vision"
        : search.screen === "exercise" && search.id
          ? "exercise"
          : search.screen === "browse"
            ? "browse"
            : "gate";

  if (activeScreen === "vision") {
    return (
      <MobileFrame>
        <Suspense fallback={<p className="p-4 text-sm text-muted-foreground">Loading camera setup…</p>}>
          <VisionCameraPrototype onBack={() => void navigate({ to: "/profile" })} />
        </Suspense>
      </MobileFrame>
    );
  }

  if (activeScreen === "play" && hunterSession) {
    return (
      <MobileFrame>
        <div className="hunter-gate-scope" data-rank={rank}>
          <HunterActiveWorkoutScreen
            session={hunterSession}
            instructor={instructor}
            questDeadline={offer?.expiresAt}
            now={gateNow}
            onInstructorChange={setHunterInstructor}
            onPause={() => void navigate({ to: "/hunter-workout", search: { screen: "gate" } })}
          />
        </div>
      </MobileFrame>
    );
  }

  if (activeScreen === "browse") {
    return (
      <MobileFrame withNav>
        <div className="hunter-gate-scope" data-rank={rank}>
          <HunterBrowseScreen
            instructor={instructor}
            onInstructorChange={setHunterInstructor}
            onSelectExercise={id => void navigate({ to: "/hunter-workout", search: { screen: "exercise", id, from: "browse" } })}
            onBack={() => void navigate({ to: "/hunter-workout", search: { screen: "gate" } })}
          />
        </div>
      </MobileFrame>
    );
  }

  if (activeScreen === "exercise" && search.id) {
    const prescribedFromSession = hunterSession
      ? [...hunterSession.session.warmup, ...hunterSession.session.main, ...hunterSession.session.cooldown]
          .find(move => move.id === search.id)
      : undefined;
    const prescribedFromOffer = offer?.prescriptions?.[activeGateStageId(offer)]?.moves
      .find(move => move.id === search.id);
    const prescribed = prescribedFromSession ?? prescribedFromOffer;

    return (
      <MobileFrame withNav>
        <div className="hunter-gate-scope" data-rank={rank}>
          <HunterExerciseDetailScreen
            exerciseId={search.id}
            prescribedMove={prescribed ? { reps: prescribed.reps, rest: prescribed.rest } : undefined}
            instructor={instructor}
            onInstructorChange={setHunterInstructor}
            onBack={() => void navigate({
              to: "/hunter-workout",
              search: { screen: search.from === "browse" ? "browse" : "gate" },
            })}
          />
        </div>
      </MobileFrame>
    );
  }

  return (
    <MobileFrame>
      <div className="hunter-gate-scope space-y-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]" data-rank={rank}>
        <header className="flex items-center justify-between gap-2">
          <Link
            to="/home"
            aria-label="Back to Home"
            className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring"
          >
            <ChevronLeft size={20} aria-hidden="true" />
            <span>Back</span>
          </Link>
          <Link
            to="/hunter-workout"
            search={{ screen: "browse" }}
            className="inline-flex min-h-11 items-center rounded-full border border-border bg-secondary px-3.5 text-xs font-semibold text-secondary-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            Browse Exercises
          </Link>
        </header>

        {savedGate && offer ? (
          <GateWorkoutPanel gate={savedGate} offer={offer} studio={studio} prioritized />
        ) : (
          <section className="rounded-2xl border border-border bg-card p-5 space-y-3">
            <h1 className="text-2xl font-bold tracking-tight">Hunter’s Gate</h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {describeGateAvailability(savedGate, gateNow)}
            </p>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/progress"
                search={{ view: "gate" }}
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
              >
                Open Hunter Hub
              </Link>
              <Link
                to="/hunter-workout"
                search={{ screen: "browse" }}
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-border bg-secondary px-4 text-sm font-semibold text-secondary-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                Browse Exercises
              </Link>
            </div>
          </section>
        )}
      </div>
    </MobileFrame>
  );
}
