import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ArrowLeft, Camera, CheckCircle2, ClipboardList, Minus, Plus, RotateCcw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exerciseById } from "@/lib/leveluplife/exercises/library";
import {
  buildSessionTechniqueSummary,
  createFormSessionAccumulator,
  recordFormObservation,
  type SessionTechniqueSummary,
} from "@/lib/leveluplife/visionFormCoach";
import { movementKindForExercise } from "@/lib/leveluplife/visionMotion";
import { DEFAULT_VOICE_COACH_PREFS, type VoiceCoachPreferences } from "@/lib/leveluplife/visionVoiceCoach";
import type { HunterInstructor, MotivationStyle } from "@/lib/leveluplife/types";
import { HunterExerciseDemo, HunterInstructorToggle } from "./HunterExerciseDemo";
import {
  useVoiceCoachSession,
  VoiceCoachHeaderControls,
  VoiceCoachSettingsPanel,
} from "./VoiceCoachControls";

const WorkoutVisionGuide = lazy(() =>
  import("./WorkoutVisionGuide").then(mod => ({ default: mod.WorkoutVisionGuide })),
);

export const AI_PRACTICE_EXERCISES = [
  { id: "push-bw", shortLabel: "Push-Ups", pattern: "push" },
  { id: "squat-bw", shortLabel: "Squats", pattern: "squat" },
  { id: "lunge-bw", shortLabel: "Reverse Lunges", pattern: "lunge" },
  { id: "pull-towel-row", shortLabel: "Towel Rows", pattern: "pull" },
  { id: "pull-db-row", shortLabel: "DB Rows", pattern: "pull" },
  { id: "core-plank", shortLabel: "Plank (Alignment)", pattern: "core" },
] as const;

export function VisionPracticeScreen({
  instructor,
  onInstructorChange,
  motivationMode = "hunter",
  voicePrefs,
  onVoicePrefsChange,
  onFinish,
}: {
  instructor: HunterInstructor;
  onInstructorChange: (next: HunterInstructor) => void;
  motivationMode?: MotivationStyle;
  voicePrefs?: VoiceCoachPreferences;
  onVoicePrefsChange?: (next: VoiceCoachPreferences) => void;
  onFinish: () => void;
}) {
  const safeVoicePrefs = voicePrefs ?? DEFAULT_VOICE_COACH_PREFS;
  const updateVoicePrefs = onVoicePrefsChange ?? (() => {});
  const [selectedId, setSelectedId] = useState<string>(AI_PRACTICE_EXERCISES[0].id);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [manualFallback, setManualFallback] = useState(false);
  const [voiceSettingsOpen, setVoiceSettingsOpen] = useState(false);
  const [repsCount, setRepsCount] = useState(0);
  const [detectedReps, setDetectedReps] = useState(0);
  const [resetEpoch, setResetEpoch] = useState(1);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [sessionSummary, setSessionSummary] = useState<SessionTechniqueSummary | null>(null);
  const syncSeqRef = useRef(0);
  const formAccRef = useRef(createFormSessionAccumulator());
  const [syncedVision, setSyncedVision] = useState<{ value: number; seq: number } | null>(null);

  const selectedEntry = AI_PRACTICE_EXERCISES.find(item => item.id === selectedId) ?? AI_PRACTICE_EXERCISES[0];
  const exercise = exerciseById(selectedEntry.id) ?? {
    id: selectedEntry.id,
    name: selectedEntry.shortLabel,
    pattern: selectedEntry.pattern,
    primaryMuscles: [],
    secondaryMuscles: [],
    instructions: [],
    defaultReps: "10",
    cue: "",
  };
  const visionKind = movementKindForExercise(exercise.id, exercise.pattern);
  const isPlank = visionKind === "plank";
  const voiceController = useVoiceCoachSession(
    safeVoicePrefs,
    motivationMode,
    `practice:${selectedEntry.id}:${resetEpoch}`,
  );

  useEffect(() => {
    if (safeVoicePrefs.enabled) {
      voiceController.announcePrep(exercise.name);
    }
  }, [safeVoicePrefs.enabled, exercise.id, exercise.name, voiceController]);

  useEffect(() => {
    setRepsCount(0);
    setDetectedReps(0);
    setSyncedVision(null);
    setSummaryOpen(false);
    setSessionSummary(null);
    formAccRef.current = createFormSessionAccumulator();
    setResetEpoch(e => e + 1);
  }, [selectedId]);

  useEffect(() => {
    if (syncedVision) {
      setRepsCount(syncedVision.value);
    }
  }, [syncedVision]);

  function openTechniqueSummary() {
    setSessionSummary(
      buildSessionTechniqueSummary(formAccRef.current, detectedReps, isPlank ? null : repsCount),
    );
    setSummaryOpen(true);
  }

  function handleReset() {
    voiceController.stopAll();
    setRepsCount(0);
    setDetectedReps(0);
    setSyncedVision(null);
    setSummaryOpen(false);
    setSessionSummary(null);
    formAccRef.current = createFormSessionAccumulator();
    setResetEpoch(e => e + 1);
  }

  return (
    <div className="space-y-4 pb-[calc(3rem+env(safe-area-inset-bottom))]">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            voiceController.stopAll();
            setCameraOpen(false);
            onFinish();
          }}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ArrowLeft size={18} aria-hidden="true" />
          Back
        </button>
        <HunterInstructorToggle value={instructor} onChange={onInstructorChange} />
      </header>

      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight">AI Vision Training</h1>
          <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground">
            Beta
          </span>
        </div>
        <p className="text-sm text-muted-foreground">
          Choose a supported exercise to practice form and repetitions offline without needing an active quest.
        </p>
      </div>

      <section aria-label="Choose exercise">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {AI_PRACTICE_EXERCISES.map(item => {
            const active = item.id === selectedEntry.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedId(item.id)}
                className={`min-h-11 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-secondary"
                }`}
              >
                {item.shortLabel}
              </button>
            );
          })}
        </div>
      </section>

      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold tracking-tight">{exercise.name}</h2>
          <span className="text-xs text-muted-foreground">
            {isPlank ? "Alignment guidance" : "Auto rep assisted"}
          </span>
        </div>
        <HunterExerciseDemo exercise={exercise} instructor={instructor} size="player" animated />
      </div>

      {manualFallback ? (
        <section
          aria-label="Manual practice fallback"
          className="rounded-2xl border border-border bg-card p-4 text-card-foreground space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <CheckCircle2 size={16} aria-hidden="true" className="text-primary shrink-0" />
              <span>Manual tracking mode active</span>
            </div>
            <VoiceCoachHeaderControls
              prefs={safeVoicePrefs}
              onChange={updateVoicePrefs}
              settingsOpen={voiceSettingsOpen}
              onToggleSettings={() => setVoiceSettingsOpen(o => !o)}
            />
          </div>
          {voiceSettingsOpen && (
            <VoiceCoachSettingsPanel prefs={safeVoicePrefs} onChange={updateVoicePrefs} />
          )}
          <p className="text-xs text-muted-foreground">
            Camera is turned off and released. Use the manual counter below or switch camera tracking back on anytime.
          </p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setManualFallback(false);
              setCameraOpen(true);
            }}
            className="min-h-11 rounded-xl text-xs font-semibold"
          >
            <Camera size={14} aria-hidden="true" className="mr-1.5" />
            Switch to camera tracking
          </Button>
        </section>
      ) : cameraOpen ? (
        <Suspense
          fallback={
            <p className="rounded-2xl border border-border bg-card p-3 text-xs text-muted-foreground">
              Loading offline camera coach…
            </p>
          }
        >
          <WorkoutVisionGuide
            exerciseId={exercise.id}
            exerciseName={exercise.name}
            pattern={exercise.pattern}
            currentSet={resetEpoch}
            autoStart
            voicePrefs={safeVoicePrefs}
            onVoicePrefsChange={updateVoicePrefs}
            voiceController={voiceController}
            onSyncReps={
              !isPlank
                ? reps => {
                    syncSeqRef.current += 1;
                    setSyncedVision({ value: Math.min(200, Math.max(0, reps)), seq: syncSeqRef.current });
                  }
                : undefined
            }
            onObservation={(obs, nextDetectedReps) => {
              recordFormObservation(formAccRef.current, obs);
              setDetectedReps(prev => (nextDetectedReps !== prev ? nextDetectedReps : prev));
            }}
            onClose={() => {
              voiceController.stopAll();
              setCameraOpen(false);
              setManualFallback(true);
              if (formAccRef.current.evaluatedFrames > 0) {
                openTechniqueSummary();
              }
            }}
          />
        </Suspense>
      ) : (
        <section className="rounded-2xl border border-border bg-card p-4 text-card-foreground space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm font-semibold">Camera stands by until you start</p>
              <p className="text-xs text-muted-foreground">
                Prop your phone 1.5–2.5 m away. All landmarks process on-device with no recording or upload.
              </p>
            </div>
            <VoiceCoachHeaderControls
              prefs={safeVoicePrefs}
              onChange={updateVoicePrefs}
              settingsOpen={voiceSettingsOpen}
              onToggleSettings={() => setVoiceSettingsOpen(o => !o)}
            />
          </div>
          {voiceSettingsOpen && (
            <VoiceCoachSettingsPanel prefs={safeVoicePrefs} onChange={updateVoicePrefs} />
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={() => {
                setManualFallback(false);
                setCameraOpen(true);
              }}
              className="min-h-11 flex-1 rounded-full text-sm font-semibold"
            >
              <Camera size={15} aria-hidden="true" className="mr-1.5" />
              Enable camera tracking
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setManualFallback(true)}
              className="min-h-11 rounded-xl text-xs font-semibold text-foreground hover:bg-secondary hover:text-secondary-foreground"
            >
              Manual fallback
            </Button>
          </div>
        </section>
      )}

      {!isPlank && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3.5 text-card-foreground">
          <div>
            <p className="text-xs text-muted-foreground">Practice repetitions</p>
            <p className="text-2xl font-bold tabular-nums">{repsCount}</p>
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
      )}

      {summaryOpen && sessionSummary && (
        <section
          aria-label="Session technique summary"
          className="rounded-2xl border border-border bg-card p-4 text-card-foreground space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardList size={15} aria-hidden="true" className="text-primary shrink-0" />
              <h3 className="text-sm font-semibold">Session technique summary</h3>
            </div>
            <button
              type="button"
              onClick={() => setSummaryOpen(false)}
              className="text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              Hide
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {!isPlank && (
              <>
                <div className="rounded-xl bg-secondary/45 px-3 py-2">
                  <p className="text-[11px] text-muted-foreground">Detected reps</p>
                  <p className="font-semibold tabular-nums">{sessionSummary.detectedReps}</p>
                </div>
                <div className="rounded-xl bg-secondary/45 px-3 py-2">
                  <p className="text-[11px] text-muted-foreground">Confirmed reps</p>
                  <p className="font-semibold tabular-nums">{sessionSummary.confirmedReps ?? 0}</p>
                </div>
              </>
            )}
            <div className="col-span-2 rounded-xl bg-secondary/45 px-3 py-2">
              <p className="text-[11px] text-muted-foreground">Most frequent cue</p>
              <p className="font-semibold text-foreground">{sessionSummary.topCue}</p>
            </div>
            <div className="col-span-2 rounded-xl bg-secondary/45 px-3 py-2">
              <p className="text-[11px] text-muted-foreground">Tracking coverage</p>
              <p className="font-medium text-foreground">{sessionSummary.coverageLabel}</p>
            </div>
          </div>
          {sessionSummary.enoughData && sessionSummary.focusAreas.length > 0 && (
            <div className="space-y-1">
              <p className="text-[11px] font-medium text-muted-foreground">Focus for next practice</p>
              <ul className="list-disc pl-4 text-xs text-foreground space-y-0.5">
                {sessionSummary.focusAreas.map(area => (
                  <li key={area}>{area}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-[11px] leading-relaxed text-muted-foreground">{sessionSummary.safetyReminder}</p>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={handleReset}
          className="min-h-11 rounded-xl px-3.5 text-foreground hover:bg-secondary hover:text-secondary-foreground"
        >
          <RotateCcw size={15} aria-hidden="true" className="mr-1.5" />
          Reset session
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            if (summaryOpen) {
              setSummaryOpen(false);
            } else {
              openTechniqueSummary();
            }
          }}
          className="min-h-11 rounded-xl px-3.5 text-foreground hover:bg-secondary hover:text-secondary-foreground"
        >
          <ClipboardList size={15} aria-hidden="true" className="mr-1.5" />
          {summaryOpen ? "Hide summary" : "Session summary"}
        </Button>
        <Button
          type="button"
          onClick={() => {
            voiceController.stopAll();
            setCameraOpen(false);
            onFinish();
          }}
          className="min-h-11 flex-1 rounded-full font-semibold"
        >
          Finish practice
        </Button>
      </div>

      <section className="rounded-2xl border border-border bg-card p-3.5 text-xs text-muted-foreground space-y-1.5">
        <p className="flex items-center gap-1.5 font-semibold text-foreground">
          <ShieldCheck size={14} aria-hidden="true" className="text-primary shrink-0" />
          Supported tracking & practice scope
        </p>
        <p>
          Automatic repetition counting and alignment feedback cover push-ups, bodyweight squats, reverse lunges, towel/dumbbell rows, and planks (manual hold timer preserved). Bicep curls, cardio, and mobility drills stay manual.
        </p>
        <p>
          Standalone AI practice does not grant XP, Hunter quest rewards, or workout credits.
        </p>
      </section>
    </div>
  );
}
