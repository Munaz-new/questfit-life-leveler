import { UNCERTAIN_WORKOUT_XP } from "@/lib/leveluplife/hunterXp";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Camera, ChevronUp } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { AI_PRACTICE_EXERCISES } from "@/components/leveluplife/hunter/VisionPracticeScreen";
import {
  useVoiceCoachSession,
  VoiceCoachHeaderControls,
  VoiceCoachSettingsPanel,
} from "@/components/leveluplife/hunter/VoiceCoachControls";
import { useApp } from "@/lib/leveluplife/store";
import { readStudioWorkouts, studioStorageKey } from "@/lib/leveluplife/studioProgression";
import { DEFAULT_VOICE_COACH_PREFS } from "@/lib/leveluplife/visionVoiceCoach";

const WorkoutVisionGuide = lazy(() =>
  import("@/components/leveluplife/hunter/WorkoutVisionGuide").then(mod => ({ default: mod.WorkoutVisionGuide })),
);

export const Route = createFileRoute("/_authenticated/gym-studio")({
  component: GymStudio,
  head: () => ({ meta: [{ title: "Gym studio — QuestFit" }] }),
});

function GymStudio() {
  const { user } = Route.useRouteContext();
  const profile = user?.id ?? "guest";
  const { state, setVoiceCoach, syncStudioWorkouts, workoutXpUncertain } = useApp();
  const [aiOpen, setAiOpen] = useState(false);
  const [voiceSettingsOpen, setVoiceSettingsOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string>(AI_PRACTICE_EXERCISES[0].id);

  const selectedEntry = AI_PRACTICE_EXERCISES.find(item => item.id === selectedId) ?? AI_PRACTICE_EXERCISES[0];
  const voicePrefs = state.voiceCoach ?? DEFAULT_VOICE_COACH_PREFS;
  const motivationMode = state.profile?.motivation ?? "hunter";
  const voiceController = useVoiceCoachSession(
    voicePrefs,
    motivationMode,
    aiOpen ? `studio:${selectedEntry.id}` : "studio-closed",
  );

  useEffect(() => {
    const key = studioStorageKey(profile);
    function sync(raw: string | null) {
      const workouts = readStudioWorkouts(raw, profile);
      if (workouts.length) syncStudioWorkouts(workouts);
    }
    function onStorage(event: StorageEvent) {
      if (event.key === key && event.storageArea === window.localStorage) sync(event.newValue);
    }
    window.addEventListener("storage", onStorage);
    try {
      sync(localStorage.getItem(key));
    } catch {
      // Storage can be unavailable in restricted browsing contexts.
    }
    return () => window.removeEventListener("storage", onStorage);
  }, [profile, syncStudioWorkouts]);
  return (
    <main className="flex h-dvh flex-col bg-background">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <Link
          to="/home"
          onClick={() => voiceController.stopAll()}
          className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ArrowLeft size={18} /> QuestFit
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-expanded={aiOpen}
            onClick={() => {
              if (aiOpen) voiceController.stopAll();
              setAiOpen(open => !open);
            }}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
              aiOpen
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-foreground hover:bg-secondary"
            }`}
          >
            {aiOpen ? <ChevronUp size={14} aria-hidden="true" /> : <Camera size={14} aria-hidden="true" />}
            <span>AI Coach</span>
          </button>
        </div>
      </header>
      {workoutXpUncertain && (
        <p className="px-4 py-2 text-xs text-muted-foreground">{UNCERTAIN_WORKOUT_XP}</p>
      )}
      {aiOpen && (
        <section
          aria-label="Gym Studio AI Coach companion"
          className="max-h-[62dvh] overflow-y-auto border-b border-border bg-background px-4 py-3 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Companion camera &amp; voice coaching runs offline alongside Gym Studio without modifying studio sets or granting extra XP.
            </p>
            <VoiceCoachHeaderControls
              prefs={voicePrefs}
              onChange={setVoiceCoach}
              settingsOpen={voiceSettingsOpen}
              onToggleSettings={() => setVoiceSettingsOpen(o => !o)}
            />
          </div>
          {voiceSettingsOpen && (
            <VoiceCoachSettingsPanel prefs={voicePrefs} onChange={setVoiceCoach} />
          )}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {AI_PRACTICE_EXERCISES.map(item => {
              const active = item.id === selectedEntry.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedId(item.id)}
                  className={`min-h-9 shrink-0 rounded-full border px-3 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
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
          <Suspense fallback={<p className="rounded-xl border border-border bg-card p-3 text-xs text-muted-foreground">Loading offline camera coach…</p>}>
            <WorkoutVisionGuide
              exerciseId={selectedEntry.id}
              exerciseName={selectedEntry.shortLabel}
              pattern={selectedEntry.pattern}
              voicePrefs={voicePrefs}
              onVoicePrefsChange={setVoiceCoach}
              voiceController={voiceController}
              onClose={() => {
                voiceController.stopAll();
                setAiOpen(false);
              }}
            />
          </Suspense>
        </section>
      )}
      <iframe
        title="GymMane training studio"
        className="min-h-0 w-full flex-1 border-0"
        src={`/gym-client/index.html?profile=${encodeURIComponent(profile)}`}
      />
    </main>
  );
}
