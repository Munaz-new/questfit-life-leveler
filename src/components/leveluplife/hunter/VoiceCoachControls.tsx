import { useEffect, useMemo, useState } from "react";
import { SlidersHorizontal, Volume2, VolumeX } from "lucide-react";
import type { MotivationStyle } from "@/lib/leveluplife/types";
import {
  createDefaultSpeechTransport,
  createVoiceCoachController,
  DEFAULT_VOICE_COACH_PREFS,
  probeOfflineSpeechSupport,
  type OfflineSpeechStatus,
  type VoiceCoachFrequency,
  type VoiceCoachPreferences,
} from "@/lib/leveluplife/visionVoiceCoach";

let pendingCompletedActivityId: string | null = null;

export function markWorkoutCompleteForSpeech(activityId: string): void {
  pendingCompletedActivityId = activityId;
}

export function consumeWorkoutCompleteForSpeech(activityId?: string): boolean {
  if (!activityId || pendingCompletedActivityId !== activityId) return false;
  pendingCompletedActivityId = null;
  return true;
}

export function useVoiceCoachSession(
  prefs: VoiceCoachPreferences | undefined,
  mode: MotivationStyle,
  contextKey: string,
) {
  const safePrefs = prefs ?? DEFAULT_VOICE_COACH_PREFS;
  const controller = useMemo(() => createVoiceCoachController(createDefaultSpeechTransport()), []);

  // Synchronously update config & context before child effects queue new speech so parent
  // context switches never cancel an announcement just scheduled by a newly mounted child.
  controller.updateConfig(safePrefs, mode);
  controller.setContext(contextKey);

  useEffect(() => {
    const stopSpeech = () => controller.stopAll();
    const onVisibility = () => {
      if (document.hidden) controller.stopAll();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", stopSpeech);
    window.addEventListener("questfit-app-background", stopSpeech);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", stopSpeech);
      window.removeEventListener("questfit-app-background", stopSpeech);
      controller.stopAll();
    };
  }, [controller]);

  return controller;
}

export function VoiceCoachHeaderControls({
  prefs,
  onChange,
  settingsOpen,
  onToggleSettings,
}: {
  prefs: VoiceCoachPreferences;
  onChange: (next: VoiceCoachPreferences) => void;
  settingsOpen: boolean;
  onToggleSettings: () => void;
}) {
  return (
    <div className="flex items-center gap-1 shrink-0">
      <button
        type="button"
        aria-label={prefs.enabled ? "Turn off Voice Coach" : "Turn on Voice Coach"}
        aria-pressed={prefs.enabled}
        onClick={() => onChange({ ...prefs, enabled: !prefs.enabled })}
        className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
          prefs.enabled
            ? "border-primary/40 bg-primary/10 text-foreground"
            : "border-border bg-card text-muted-foreground hover:text-foreground"
        }`}
      >
        {prefs.enabled ? <Volume2 size={13} aria-hidden="true" /> : <VolumeX size={13} aria-hidden="true" />}
        <span>{prefs.enabled ? "Voice on" : "Voice off"}</span>
      </button>
      <button
        type="button"
        aria-label="Voice coaching settings"
        aria-expanded={settingsOpen}
        onClick={onToggleSettings}
        className={`grid size-9 place-items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
          settingsOpen
            ? "border-primary/40 bg-primary/10 text-foreground"
            : "border-border bg-card text-muted-foreground hover:text-foreground"
        }`}
      >
        <SlidersHorizontal size={13} aria-hidden="true" />
      </button>
    </div>
  );
}

const FREQUENCIES: Array<{ id: VoiceCoachFrequency; label: string; hint: string }> = [
  { id: "minimal", label: "Minimal", hint: "Key transitions & safety only" },
  { id: "balanced", label: "Balanced", hint: "Milestones & reliable form cues" },
  { id: "detailed", label: "Detailed", hint: "More frequent guidance" },
];

export function VoiceCoachSettingsPanel({
  prefs,
  onChange,
}: {
  prefs: VoiceCoachPreferences;
  onChange: (next: VoiceCoachPreferences) => void;
}) {
  const [speechStatus, setSpeechStatus] = useState<OfflineSpeechStatus>(() => probeOfflineSpeechSupport());

  useEffect(() => {
    setSpeechStatus(probeOfflineSpeechSupport());
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const refresh = () => setSpeechStatus(probeOfflineSpeechSupport());
    window.speechSynthesis.addEventListener?.("voiceschanged", refresh);
    return () => window.speechSynthesis.removeEventListener?.("voiceschanged", refresh);
  }, [prefs.enabled]);

  return (
    <section
      aria-label="Voice coaching preferences"
      className="rounded-xl border border-border bg-secondary/35 p-3 text-xs space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-foreground">Voice Coach (Offline)</p>
          <p className="text-[11px] text-muted-foreground">{speechStatus.reason}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={prefs.enabled}
          aria-label="Enable Voice Coach"
          onClick={() => onChange({ ...prefs, enabled: !prefs.enabled })}
          className={`min-h-9 shrink-0 rounded-full border px-3 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
            prefs.enabled
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-foreground"
          }`}
        >
          {prefs.enabled ? "Enabled" : "Off"}
        </button>
      </div>

      <div className="space-y-1.5">
        <span className="block text-[11px] font-medium text-muted-foreground">Coaching frequency</span>
        <div role="group" aria-label="Coaching frequency" className="grid grid-cols-3 gap-1.5">
          {FREQUENCIES.map(item => {
            const active = prefs.frequency === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ ...prefs, frequency: item.id })}
                className={`min-h-9 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-secondary"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-muted-foreground">
          {FREQUENCIES.find(item => item.id === prefs.frequency)?.hint}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1">
          <span className="flex justify-between text-[11px] text-muted-foreground">
            <span>Voice speed</span>
            <span className="tabular-nums font-medium text-foreground">{prefs.rate.toFixed(2)}x</span>
          </span>
          <input
            type="range"
            min={0.75}
            max={1.35}
            step={0.05}
            value={prefs.rate}
            aria-label="Voice speed"
            onChange={e => onChange({ ...prefs, rate: Number(e.target.value) })}
            className="w-full accent-primary"
          />
        </label>
        <label className="space-y-1">
          <span className="flex justify-between text-[11px] text-muted-foreground">
            <span>Volume</span>
            <span className="tabular-nums font-medium text-foreground">{Math.round(prefs.volume * 100)}%</span>
          </span>
          <input
            type="range"
            min={0.1}
            max={1.0}
            step={0.1}
            value={prefs.volume}
            aria-label="Voice volume"
            onChange={e => onChange({ ...prefs, volume: Number(e.target.value) })}
            className="w-full accent-primary"
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ["repAnnouncements", "Rep milestones"],
            ["techniqueFeedback", "Form feedback"],
            ["restAnnouncements", "Rest cues"],
            ["encouragement", "Motivation"],
          ] as const
        ).map(([key, label]) => {
          const checked = prefs[key];
          return (
            <button
              key={key}
              type="button"
              role="switch"
              aria-checked={checked}
              onClick={() => onChange({ ...prefs, [key]: !checked })}
              className={`flex min-h-9 items-center justify-between gap-1.5 rounded-lg border px-2.5 text-left text-[11px] font-medium focus-visible:outline-2 focus-visible:outline-ring ${
                checked
                  ? "border-primary/35 bg-primary/10 text-foreground"
                  : "border-border bg-card text-muted-foreground"
              }`}
            >
              <span className="truncate">{label}</span>
              <span className="shrink-0 font-semibold">{checked ? "On" : "Off"}</span>
            </button>
          );
        })}
      </div>

      <p className="text-[11px] text-muted-foreground">
        Uses on-device voice output only when enabled. Microphone access is never requested.
      </p>
    </section>
  );
}
