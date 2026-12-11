import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Camera, Check, ChevronRight, Clock, Minus, Pause, Play, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { parseTarget } from "@/lib/leveluplife/engine/xp";
import { exerciseById, EXERCISES, HOME_EXERCISES } from "@/lib/leveluplife/exercises/library";
import { muscleLabel } from "@/lib/leveluplife/exercises/muscleLabel";
import { useApp } from "@/lib/leveluplife/store";
import { movementKindForExercise } from "@/lib/leveluplife/visionMotion";
import {
  DEFAULT_VOICE_COACH_PREFS,
  type VoiceCoachPreferences,
  type createVoiceCoachController,
} from "@/lib/leveluplife/visionVoiceCoach";
import { SET_KINDS, type HunterInstructor, type HunterSessionState, type SetPerformance } from "@/lib/leveluplife/types";
import { HunterExerciseDemo, HunterInstructorToggle } from "./HunterExerciseDemo";
import {
  markWorkoutCompleteForSpeech,
  useVoiceCoachSession,
  VoiceCoachHeaderControls,
  VoiceCoachSettingsPanel,
} from "./VoiceCoachControls";

const WorkoutVisionGuide = lazy(() =>
  import("./WorkoutVisionGuide").then(mod => ({ default: mod.WorkoutVisionGuide })),
);

const MUSCLE_FILTERS = [
  { id: "all", label: "All" },
  { id: "chest", label: "Chest" },
  { id: "upper_back", label: "Back" },
  { id: "quads", label: "Quads" },
  { id: "glutes", label: "Glutes" },
  { id: "core", label: "Core" },
  { id: "mobility", label: "Mobility" },
  { id: "cardio", label: "Cardio" },
] as const;

export function HunterBrowseScreen({
  instructor,
  onInstructorChange,
  onSelectExercise,
  onBack,
}: {
  instructor: HunterInstructor;
  onInstructorChange: (next: HunterInstructor) => void;
  onSelectExercise: (id: string) => void;
  onBack: () => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof MUSCLE_FILTERS)[number]["id"]>("all");

  const catalog = useMemo(() => {
    const term = query.trim().toLowerCase();
    const pool = term || filter !== "all" ? EXERCISES : HOME_EXERCISES;
    return pool
      .filter(ex => {
        if (filter === "mobility" && ex.pattern !== "mobility") return false;
        if (filter === "cardio" && ex.pattern !== "cardio") return false;
        if (filter !== "all" && filter !== "mobility" && filter !== "cardio") {
          if (!ex.primaryMuscles.includes(filter) && !ex.secondaryMuscles.includes(filter)) return false;
        }
        if (!term) return true;
        const hay = `${ex.name} ${ex.pattern} ${ex.primaryMuscles.join(" ")} ${ex.equipment}`.toLowerCase();
        return hay.includes(term);
      })
      .slice(0, 48);
  }, [query, filter]);

  return (
    <div className="space-y-4 pb-24">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ArrowLeft size={18} aria-hidden="true" />
          Hunter’s Gate
        </button>
        <HunterInstructorToggle value={instructor} onChange={onInstructorChange} />
      </header>

      <div>
        <h1 className="text-2xl font-bold tracking-tight">Browse Exercises</h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Form reference for Hunter’s Gate. Switching instructors keeps targets and rewards unchanged.
        </p>
      </div>

      <div className="library-search">
        <Search size={18} aria-hidden="true" />
        <input
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="Search exercises"
          aria-label="Search exercises"
          className="min-w-0 flex-1"
        />
        {query && (
          <button type="button" onClick={() => setQuery("")} aria-label="Clear search">
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar" role="group" aria-label="Muscle filters">
        {MUSCLE_FILTERS.map(item => {
          const active = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(item.id)}
              className={`min-h-11 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                active
                  ? "hunter-gate-badge"
                  : "border-border bg-secondary text-secondary-foreground"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {catalog.length === 0 ? (
        <p className="rounded-2xl border border-border bg-secondary p-4 text-sm text-muted-foreground">
          No exercises matched your search. Clear filters to view all Hunter exercises.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {catalog.map(ex => (
            <button
              key={ex.id}
              type="button"
              onClick={() => onSelectExercise(ex.id)}
              className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card p-2.5 text-left transition-colors hover:border-ring focus-visible:outline-2 focus-visible:outline-ring"
            >
              <HunterExerciseDemo exercise={ex} instructor={instructor} size="thumb" animated={false} />
              <span className="mt-2 line-clamp-2 text-sm font-semibold leading-snug text-card-foreground">
                {ex.name}
              </span>
              <span className="mt-0.5 text-xs capitalize text-muted-foreground">
                {muscleLabel(ex.primaryMuscles[0] ?? ex.pattern)} · {ex.difficulty}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function HunterExerciseDetailScreen({
  exerciseId,
  prescribedMove,
  instructor,
  onInstructorChange,
  onBack,
}: {
  exerciseId: string;
  prescribedMove?: { reps: string; rest: number };
  instructor: HunterInstructor;
  onInstructorChange: (next: HunterInstructor) => void;
  onBack: () => void;
}) {
  const exercise = exerciseById(exerciseId);
  if (!exercise) {
    return (
      <div className="space-y-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold"
        >
          <ArrowLeft size={18} aria-hidden="true" />
          Back
        </button>
        <p className="text-sm text-muted-foreground">Exercise not found.</p>
      </div>
    );
  }

  const setsReps = prescribedMove?.reps ?? exercise.defaultReps;
  const restSec = prescribedMove?.rest ?? exercise.defaultRest;

  return (
    <div className="space-y-4 pb-24">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ArrowLeft size={18} aria-hidden="true" />
          Back
        </button>
        <HunterInstructorToggle value={instructor} onChange={onInstructorChange} />
      </header>

      <HunterExerciseDemo exercise={exercise} instructor={instructor} size="detail" animated />

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="hunter-gate-badge rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize">
            {exercise.difficulty}
          </span>
          <span className="rounded-full border border-border bg-secondary/50 px-2.5 py-0.5 text-xs font-medium capitalize text-muted-foreground">
            {exercise.pattern}
          </span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight">{exercise.name}</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">{exercise.cue}</p>
      </div>

      <dl className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl border border-border bg-card px-2 py-3">
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Prescription</dt>
          <dd className="mt-1 text-sm font-bold tabular-nums text-foreground">{setsReps}</dd>
        </div>
        <div className="rounded-2xl border border-border bg-card px-2 py-3">
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Rest</dt>
          <dd className="mt-1 text-sm font-bold tabular-nums text-foreground">{restSec > 0 ? `${restSec}s` : "None"}</dd>
        </div>
        <div className="rounded-2xl border border-border bg-card px-2 py-3">
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Equipment</dt>
          <dd className="mt-1 text-sm font-bold capitalize text-foreground">{exercise.equipment}</dd>
        </div>
      </dl>

      <section aria-label="Target muscles" className="rounded-2xl border border-border bg-card p-4 space-y-2.5">
        <h2 className="text-sm font-semibold">Target muscles</h2>
        <div className="flex flex-wrap gap-2">
          {exercise.primaryMuscles.map(muscle => (
            <span key={muscle} className="hunter-gate-badge rounded-full px-3 py-1 text-xs font-semibold">
              {muscleLabel(muscle)}
            </span>
          ))}
          {exercise.secondaryMuscles.map(muscle => (
            <span key={muscle} className="rounded-full border border-border bg-secondary/60 px-3 py-1 text-xs font-medium text-secondary-foreground">
              {muscleLabel(muscle)}
            </span>
          ))}
        </div>
      </section>

      {exercise.instructions.length > 0 && (
        <section aria-label="Instructions" className="rounded-2xl border border-border bg-card p-4 space-y-2.5">
          <h2 className="text-sm font-semibold">Form checklist</h2>
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-foreground">
            {exercise.instructions.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </section>
      )}

      <p className="text-xs text-muted-foreground">
        Browsing or practicing exercises does not count as clearing a Hunter’s Gate quest.
      </p>
    </div>
  );
}

export function HunterActiveWorkoutScreen({
  session,
  instructor,
  questDeadline,
  now,
  onInstructorChange,
  onPause,
}: {
  session: HunterSessionState;
  instructor: HunterInstructor;
  questDeadline?: number;
  now?: number;
  onInstructorChange: (next: HunterInstructor) => void;
  onPause: () => void;
}) {
  const navigate = useNavigate();
  const {
    state,
    setVoiceCoach,
    bumpHunterSet,
    completeHunterMove,
    skipHunterMove,
    enterHunterRest,
    exitHunterRest,
    finishHunterSession,
  } = useApp();
  const finishing = useRef(false);

  const allMoves = [...session.session.warmup, ...session.session.main, ...session.session.cooldown];
  const move = allMoves[session.cursor];
  const isLast = session.cursor >= allMoves.length - 1;
  const block: "Warm-up" | "Main" | "Cool-down" =
    session.cursor < session.session.warmup.length
      ? "Warm-up"
      : session.cursor >= session.session.warmup.length + session.session.main.length
        ? "Cool-down"
        : "Main";

  const voicePrefs = state.voiceCoach ?? DEFAULT_VOICE_COACH_PREFS;
  const motivationMode = state.profile?.motivation ?? "hunter";
  const voiceContextKey = session.inRest
    ? `hunter-rest:${session.cursor}`
    : `hunter-move:${session.cursor}:${move.id}:${session.currentSet}`;
  const voiceController = useVoiceCoachSession(voicePrefs, motivationMode, voiceContextKey);

  useEffect(() => {
    if (!session.inRest && session.currentSet === 1 && voicePrefs.enabled && move) {
      voiceController.announcePrep(move.name, move.reps, `hunter-move:${session.cursor}:${move.id}:1`);
    }
  }, [session.inRest, session.currentSet, session.cursor, move, voicePrefs.enabled, voiceController]);

  function finish() {
    finishing.current = true;
    markWorkoutCompleteForSpeech(session.activityId ?? "last");
    finishHunterSession();
    void navigate({ to: "/workout/summary" });
  }

  function advance() {
    if (isLast) finish();
    else if (move.rest > 0) enterHunterRest();
    else exitHunterRest();
    window.scrollTo(0, 0);
  }

  const pct = allMoves.length ? Math.round(((session.cursor + (session.inRest ? 0.5 : 0)) / allMoves.length) * 100) : 0;

  return (
    <div className="space-y-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <header className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              voiceController.stopAll();
              onPause();
            }}
            aria-label="Pause workout and return to Hunter's Gate"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-secondary px-3.5 text-xs font-semibold text-secondary-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Pause size={14} aria-hidden="true" />
            Pause
          </button>
          <HunterInstructorToggle value={instructor} onChange={onInstructorChange} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="truncate font-semibold text-foreground">{session.session.protocolName}</span>
          <div className="flex items-center gap-2 tabular-nums text-muted-foreground">
            <span>{block} · {session.cursor + 1} / {allMoves.length}</span>
            {questDeadline && now && (() => {
              const remMin = Math.max(0, Math.floor((questDeadline - now) / 60_000));
              const hrs = Math.floor(remMin / 60);
              const mins = remMin % 60;
              return (
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground">
                  <Clock size={11} aria-hidden="true" className="hunter-gate-accent-text shrink-0" />
                  {hrs > 0 ? `${hrs}h ${mins}m left` : `${Math.max(1, mins)}m left`}
                </span>
              );
            })()}
          </div>
        </div>
        <div
          role="progressbar"
          aria-label="Quest workout progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          className="h-1.5 w-full overflow-hidden rounded-full bg-secondary"
        >
          <div
            className="hunter-gate-progress h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
            style={{ width: `${Math.max(6, pct)}%` }}
          />
        </div>
      </header>

      {session.inRest ? (
        <HunterRestScreen
          restSec={Math.max(15, move.rest || 30)}
          nextMove={allMoves[Math.min(allMoves.length - 1, session.cursor + 1)]}
          voicePrefs={voicePrefs}
          onVoicePrefsChange={setVoiceCoach}
          voiceController={voiceController}
          onDone={exitHunterRest}
        />
      ) : (
        <HunterExerciseStage
          key={`${session.cursor}-${move.id}`}
          move={move}
          block={block}
          currentSet={session.currentSet}
          instructor={instructor}
          isLast={isLast}
          voicePrefs={voicePrefs}
          onVoicePrefsChange={setVoiceCoach}
          voiceController={voiceController}
          onLogSet={perf => {
            voiceController.announceSetComplete(session.currentSet);
            bumpHunterSet(perf);
          }}
          onCompleteMove={perf => {
            if (!isLast) voiceController.announceSetComplete(session.currentSet);
            completeHunterMove(perf);
            advance();
          }}
          onSkip={() => {
            voiceController.stopAll();
            skipHunterMove();
            advance();
          }}
        />
      )}
    </div>
  );
}

export function HunterRestScreen({
  restSec,
  nextMove,
  voicePrefs,
  onVoicePrefsChange,
  voiceController,
  onDone,
}: {
  restSec: number;
  nextMove: { id: string; name: string; reps: string };
  voicePrefs: VoiceCoachPreferences;
  onVoicePrefsChange: (next: VoiceCoachPreferences) => void;
  voiceController: ReturnType<typeof createVoiceCoachController>;
  onDone: () => void;
}) {
  const [remaining, setRemaining] = useState(restSec);
  const [voiceSettingsOpen, setVoiceSettingsOpen] = useState(false);

  useEffect(() => {
    if (voicePrefs.enabled) {
      voiceController.announceRest(restSec, nextMove.name);
    }
  }, [restSec, nextMove.name, voicePrefs.enabled, voiceController]);

  useEffect(() => {
    if (remaining <= 0) {
      onDone();
      return;
    }
    if (voicePrefs.enabled && (remaining === 10 || remaining === 30)) {
      voiceController.announceRestCountdown(remaining, nextMove.name);
    }
    const timer = window.setTimeout(() => setRemaining(prev => prev - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [remaining, onDone, nextMove.name, voicePrefs.enabled, voiceController]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-card p-6 text-center space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Rest timer</p>
        <p className="text-6xl font-bold tabular-nums">{remaining}s</p>
        <p className="text-xs text-muted-foreground">Recover before your next exercise</p>
      </div>
      <div className="rounded-2xl border border-border bg-secondary p-4 text-secondary-foreground space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs text-muted-foreground">Up next</p>
            <p className="mt-0.5 text-base font-semibold">{nextMove.name}</p>
            <p className="text-xs text-muted-foreground">{nextMove.reps}</p>
          </div>
          <VoiceCoachHeaderControls
            prefs={voicePrefs}
            onChange={onVoicePrefsChange}
            settingsOpen={voiceSettingsOpen}
            onToggleSettings={() => setVoiceSettingsOpen(o => !o)}
          />
        </div>
        {voiceSettingsOpen && (
          <VoiceCoachSettingsPanel prefs={voicePrefs} onChange={onVoicePrefsChange} />
        )}
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="min-h-11 rounded-xl" onClick={() => setRemaining(r => r + 15)}>
          <Plus size={16} aria-hidden="true" className="mr-1" /> 15s
        </Button>
        <Button type="button" className="min-h-11 flex-1 rounded-full font-semibold" onClick={() => {
          voiceController.stopAll();
          onDone();
        }}>
          Skip rest <ChevronRight size={16} aria-hidden="true" className="ml-1" />
        </Button>
      </div>
    </div>
  );
}

export function HunterExerciseStage({
  move,
  block,
  currentSet,
  instructor,
  isLast,
  voicePrefs,
  onVoicePrefsChange,
  voiceController,
  onLogSet,
  onCompleteMove,
  onSkip,
  onVisionRepDetected,
  skipLabel,
}: {
  move: { id: string; name: string; pattern: string; reps: string; rest: number; cue: string };
  block: string;
  currentSet: number;
  instructor: HunterInstructor;
  isLast: boolean;
  voicePrefs: VoiceCoachPreferences;
  onVoicePrefsChange: (next: VoiceCoachPreferences) => void;
  voiceController: ReturnType<typeof createVoiceCoachController>;
  onLogSet: (performance?: SetPerformance) => void;
  onCompleteMove: (performance?: SetPerformance) => void;
  onSkip: () => void;
  onVisionRepDetected?: (reps: number) => void;
  skipLabel?: string;
}) {
  const exercise = exerciseById(move.id) ?? {
    id: move.id,
    name: move.name,
    primaryMuscles: [],
    secondaryMuscles: [],
    instructions: [],
  };
  const target = parseTarget(move.reps);
  const visionKind = movementKindForExercise(move.id, move.pattern);
  const [showVision, setShowVision] = useState(false);
  const [voiceSettingsOpen, setVoiceSettingsOpen] = useState(false);
  const [syncedVision, setSyncedVision] = useState<{ setNum: number; value: number; seq: number } | null>(null);
  const syncSeqRef = useRef(0);
  const lastVisionRepRef = useRef(0);

  useEffect(() => {
    lastVisionRepRef.current = 0;
  }, [move.id, currentSet]);

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {block} · {move.name}
        </p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight">{move.name}</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {"instructions" in exercise && exercise.instructions.length > 0 ? exercise.instructions[0] : move.cue}
        </p>
      </div>

      <HunterExerciseDemo exercise={exercise} instructor={instructor} size="player" animated />

      {showVision && visionKind !== "manual" && (
        <Suspense fallback={<p className="rounded-2xl border border-border bg-card p-3 text-xs text-muted-foreground">Preparing optional camera guide…</p>}>
          <WorkoutVisionGuide
            exerciseId={move.id}
            exerciseName={move.name}
            pattern={move.pattern}
            currentSet={currentSet}
            targetReps={target.kind === "reps" ? Math.max(1, parseInt(target.perSet, 10) || 1) : undefined}
            voicePrefs={voicePrefs}
            onVoicePrefsChange={onVoicePrefsChange}
            voiceController={voiceController}
            onObservation={onVisionRepDetected ? (_obs, detectedReps) => {
              if (detectedReps > lastVisionRepRef.current) {
                lastVisionRepRef.current = detectedReps;
                onVisionRepDetected(detectedReps);
              }
            } : undefined}
            onSyncReps={target.kind === "reps" ? reps => {
              syncSeqRef.current += 1;
              setSyncedVision({ setNum: currentSet, value: Math.min(200, Math.max(0, reps)), seq: syncSeqRef.current });
            } : undefined}
            onClose={() => setShowVision(false)}
          />
        </Suspense>
      )}

      {target.kind === "reps" ? (
        <HunterRepsCard
          sets={target.sets}
          perSet={target.perSet}
          currentSet={currentSet}
          syncedVision={syncedVision?.setNum === currentSet ? syncedVision : undefined}
          isLastMove={isLast}
          onLogSet={onLogSet}
          onCompleteMove={onCompleteMove}
        />
      ) : (
        <HunterTimedCard
          seconds={target.seconds}
          sets={target.sets ?? 1}
          currentSet={currentSet}
          perSet={Boolean(target.perSet)}
          perSide={Boolean(target.perSide)}
          isLastMove={isLast}
          onLogSet={onLogSet}
          onCompleteMove={onCompleteMove}
        />
      )}

      {visionKind !== "manual" && !showVision && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowVision(true)}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Camera size={14} aria-hidden="true" className="text-primary shrink-0" />
              <span>Optional camera form guide (Beta)</span>
            </button>
            <VoiceCoachHeaderControls
              prefs={voicePrefs}
              onChange={onVoicePrefsChange}
              settingsOpen={voiceSettingsOpen}
              onToggleSettings={() => setVoiceSettingsOpen(o => !o)}
            />
          </div>
          {voiceSettingsOpen && (
            <VoiceCoachSettingsPanel prefs={voicePrefs} onChange={onVoicePrefsChange} />
          )}
        </div>
      )}

      {visionKind === "manual" && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-card px-3.5 py-2.5">
            <span className="text-xs font-medium text-muted-foreground">Voice coaching</span>
            <VoiceCoachHeaderControls
              prefs={voicePrefs}
              onChange={onVoicePrefsChange}
              settingsOpen={voiceSettingsOpen}
              onToggleSettings={() => setVoiceSettingsOpen(o => !o)}
            />
          </div>
          {voiceSettingsOpen && (
            <VoiceCoachSettingsPanel prefs={voicePrefs} onChange={onVoicePrefsChange} />
          )}
        </div>
      )}

      {"instructions" in exercise && exercise.instructions.length > 0 && (
        <details className="rounded-2xl border border-border bg-card p-3 text-sm">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">Instructions & target muscles</summary>
          <div className="space-y-3 pt-2">
            {"primaryMuscles" in exercise && exercise.primaryMuscles.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {exercise.primaryMuscles.map(muscle => (
                  <span key={muscle} className="hunter-gate-badge rounded-full px-2.5 py-0.5 text-xs font-semibold">
                    {muscleLabel(muscle)}
                  </span>
                ))}
              </div>
            )}
            <ol className="list-decimal space-y-1.5 pl-5 text-xs text-muted-foreground">
              {exercise.instructions.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </div>
        </details>
      )}

      <div className="text-center">
        <button
          type="button"
          onClick={onSkip}
          className="min-h-11 px-3 text-xs text-muted-foreground underline-offset-4 hover:underline"
        >
          {skipLabel ?? (isLast ? "Skip move & finish stage (no XP)" : "Skip move (no XP)")}
        </button>
      </div>
    </div>
  );
}

function HunterRepsCard({
  sets,
  perSet,
  currentSet,
  syncedVision,
  isLastMove,
  onLogSet,
  onCompleteMove,
}: {
  sets: number;
  perSet: string;
  currentSet: number;
  syncedVision?: { value: number; seq: number };
  isLastMove: boolean;
  onLogSet: (performance?: SetPerformance) => void;
  onCompleteMove: (performance?: SetPerformance) => void;
}) {
  const defaultReps = Math.max(1, parseInt(perSet, 10) || 1);
  const [repsCount, setRepsCount] = useState(defaultReps);
  const [weightKg, setWeightKg] = useState("");
  const [kind, setKind] = useState<(typeof SET_KINDS)[number]>("Normal");
  const [rpe, setRpe] = useState<number | undefined>();
  const isLastSet = currentSet >= sets;

  useEffect(() => {
    setRepsCount(defaultReps);
  }, [currentSet, defaultReps]);

  useEffect(() => {
    if (syncedVision) {
      setRepsCount(syncedVision.value);
    }
  }, [syncedVision]);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-border bg-card px-3.5 py-2.5">
          <p className="text-[11px] font-medium text-muted-foreground">Target</p>
          <p className="mt-0.5 text-2xl font-bold tabular-nums">{sets} × {perSet}</p>
        </div>
        <div className="rounded-2xl border border-border bg-card px-3.5 py-2.5 text-right">
          <p className="text-[11px] font-medium text-muted-foreground">Set counter</p>
          <p className="mt-0.5 text-2xl font-bold tabular-nums">
            Set {currentSet} <span className="text-sm font-normal text-muted-foreground">/ {sets}</span>
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3.5 text-card-foreground">
        <div>
          <p className="text-xs text-muted-foreground">Repetition counter</p>
          <p className="text-lg font-bold tabular-nums">
            {repsCount} <span className="text-sm font-normal text-muted-foreground">/ {defaultReps}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Decrease repetitions"
            onClick={() => setRepsCount(c => Math.max(0, c - 1))}
            className="grid size-11 place-items-center rounded-xl border border-border bg-card text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Minus size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Increase repetitions"
            onClick={() => setRepsCount(c => Math.min(200, c + 1))}
            className="grid size-11 place-items-center rounded-xl border border-border bg-card text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Plus size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      <details className="rounded-xl border border-border p-3 text-xs">
        <summary className="cursor-pointer font-semibold">Load & effort (optional)</summary>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <label className="space-y-1">
            <span>Load (kg)</span>
            <input
              type="number"
              min={0}
              max={500}
              step="any"
              placeholder="0"
              value={weightKg}
              onChange={e => setWeightKg(e.target.value)}
              className="quest-select w-full px-2 py-2"
            />
          </label>
          <label className="space-y-1">
            <span>Set type</span>
            <select
              value={kind}
              onChange={e => setKind(e.target.value as typeof kind)}
              className="quest-select w-full p-2"
            >
              {SET_KINDS.map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label className="space-y-1">
            <span>RPE</span>
            <select
              value={rpe ?? ""}
              onChange={e => setRpe(e.target.value ? Number(e.target.value) : undefined)}
              className="quest-select w-full p-2"
            >
              <option value="">—</option>
              {[5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map(val => (
                <option key={val} value={val}>{val}</option>
              ))}
            </select>
          </label>
        </div>
      </details>

      <Button
        type="button"
        onClick={() => {
          const perf: SetPerformance = {
            reps: repsCount,
            weightKg: weightKg ? Number(weightKg) : undefined,
            kind: kind === "Normal" ? undefined : kind,
            rpe,
          };
          setKind("Normal");
          setRpe(undefined);
          if (isLastSet) onCompleteMove(perf);
          else onLogSet(perf);
        }}
        className="min-h-12 w-full rounded-full text-base font-semibold"
      >
        <Check size={18} aria-hidden="true" className="mr-1.5" />
        {isLastSet ? (isLastMove ? "Complete quest workout" : "Complete exercise") : "Complete set"}
      </Button>
    </div>
  );
}

function HunterTimedCard({
  seconds,
  sets,
  currentSet,
  perSet,
  perSide,
  isLastMove,
  onLogSet,
  onCompleteMove,
}: {
  seconds: number;
  sets: number;
  currentSet: number;
  perSet: boolean;
  perSide: boolean;
  isLastMove: boolean;
  onLogSet: (performance?: SetPerformance) => void;
  onCompleteMove: (performance?: SetPerformance) => void;
}) {
  const [remaining, setRemaining] = useState(seconds);
  const [running, setRunning] = useState(false);
  const total = useRef(seconds);
  const isLastSet = currentSet >= sets;

  useEffect(() => {
    setRemaining(seconds);
    total.current = seconds;
    setRunning(false);
  }, [seconds, currentSet]);

  useEffect(() => {
    if (!running) return;
    if (remaining <= 0) {
      setRunning(false);
      if (isLastSet || !perSet) onCompleteMove();
      else onLogSet();
      return;
    }
    const timer = window.setTimeout(() => setRemaining(r => r - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [running, remaining, isLastSet, perSet, onCompleteMove, onLogSet]);

  const mm = Math.floor(remaining / 60).toString().padStart(2, "0");
  const ss = (remaining % 60).toString().padStart(2, "0");

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-border bg-card p-4 space-y-4">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="text-xs text-muted-foreground">Timed target</p>
            <p className="text-4xl font-bold tabular-nums">{mm}:{ss}</p>
          </div>
          {perSet && (
            <div className="text-right">
              <p className="text-xs text-muted-foreground">{perSide ? "Side" : "Set counter"}</p>
              <p className="text-xl font-bold tabular-nums">
                {perSide ? ((currentSet - 1) % 2) + 1 : currentSet} / {perSide ? 2 : sets}
              </p>
            </div>
          )}
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1 rounded-xl"
            onClick={() => setRunning(r => !r)}
          >
            {running ? <Pause size={16} aria-hidden="true" className="mr-1.5" /> : <Play size={16} aria-hidden="true" className="mr-1.5" />}
            {running ? "Pause timer" : remaining < total.current ? "Resume timer" : "Start timer"}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 rounded-xl"
            onClick={() => setRemaining(r => r + 15)}
          >
            <Plus size={16} aria-hidden="true" className="mr-1" /> 15s
          </Button>
        </div>
      </div>
      <Button
        type="button"
        onClick={() => {
          setRunning(false);
          if (isLastSet || !perSet) onCompleteMove();
          else onLogSet();
        }}
        className="min-h-12 w-full rounded-full text-base font-semibold"
      >
        <Check size={18} aria-hidden="true" className="mr-1.5" />
        {isLastSet || !perSet ? (isLastMove ? "Complete quest workout" : "Complete exercise") : "Complete set"}
      </Button>
    </div>
  );
}
