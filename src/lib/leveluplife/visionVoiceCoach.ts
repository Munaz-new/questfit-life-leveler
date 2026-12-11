import type { MotivationStyle } from "./types";
import type { FormObservation } from "./visionFormCoach";

export type VoiceCoachFrequency = "minimal" | "balanced" | "detailed";

export interface VoiceCoachPreferences {
  enabled: boolean;
  rate: number;
  volume: number;
  frequency: VoiceCoachFrequency;
  repAnnouncements: boolean;
  techniqueFeedback: boolean;
  restAnnouncements: boolean;
  encouragement: boolean;
}

export const DEFAULT_VOICE_COACH_PREFS: VoiceCoachPreferences = {
  enabled: false,
  rate: 1.0,
  volume: 0.9,
  frequency: "balanced",
  repAnnouncements: true,
  techniqueFeedback: true,
  restAnnouncements: true,
  encouragement: true,
};

export type OfflineSpeechEngine = "android-tts" | "web-speech-local" | "none";

export interface OfflineSpeechStatus {
  available: boolean;
  engine: OfflineSpeechEngine;
  voiceName?: string;
  reason: string;
}

export interface SpeechTransport {
  readonly engine: OfflineSpeechEngine;
  probe: () => OfflineSpeechStatus;
  speak: (text: string, opts: { rate: number; volume: number; onEnd: () => void }) => void;
  stop: () => void;
}

export type CoachingEventKind =
  | "prep"
  | "positioning"
  | "rep_milestone"
  | "technique"
  | "set_complete"
  | "rest"
  | "next_exercise"
  | "workout_complete"
  | "encouragement";

export interface CoachingAnnouncement {
  kind: CoachingEventKind;
  text: string;
  dedupeKey: string;
  priority: 1 | 2 | 3 | 4;
  contextKey: string;
  minIntervalMs?: number;
}

interface AndroidSpeechBridge {
  getStatusJson?: () => string;
  speak?: (text: string, rate: number, volume: number, utteranceId: string) => void;
  stop?: () => void;
}

declare global {
  interface Window {
    QuestFitSpeech?: AndroidSpeechBridge;
  }
}

export function normalizeVoiceCoachPrefs(raw: unknown): VoiceCoachPreferences {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_VOICE_COACH_PREFS };
  const v = raw as Partial<VoiceCoachPreferences>;
  const rate = typeof v.rate === "number" && Number.isFinite(v.rate) ? Math.min(1.35, Math.max(0.75, Math.round(v.rate * 20) / 20)) : DEFAULT_VOICE_COACH_PREFS.rate;
  const volume = typeof v.volume === "number" && Number.isFinite(v.volume) ? Math.min(1, Math.max(0.1, Math.round(v.volume * 20) / 20)) : DEFAULT_VOICE_COACH_PREFS.volume;
  const frequency: VoiceCoachFrequency =
    v.frequency === "minimal" || v.frequency === "balanced" || v.frequency === "detailed"
      ? v.frequency
      : DEFAULT_VOICE_COACH_PREFS.frequency;
  return {
    enabled: typeof v.enabled === "boolean" ? v.enabled : DEFAULT_VOICE_COACH_PREFS.enabled,
    rate,
    volume,
    frequency,
    repAnnouncements: typeof v.repAnnouncements === "boolean" ? v.repAnnouncements : true,
    techniqueFeedback: typeof v.techniqueFeedback === "boolean" ? v.techniqueFeedback : true,
    restAnnouncements: typeof v.restAnnouncements === "boolean" ? v.restAnnouncements : true,
    encouragement: typeof v.encouragement === "boolean" ? v.encouragement : true,
  };
}

function pickLocalWebVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !window.speechSynthesis?.getVoices) {
    return null;
  }
  const voices = window.speechSynthesis.getVoices() ?? [];
  // Strictly allow local offline voices only; never use network/cloud synthesis voices.
  const local = voices.filter(v => v.localService === true);
  if (local.length === 0) return null;
  const preferredLang = typeof navigator !== "undefined" ? navigator.language.toLowerCase() : "en";
  return (
    local.find(v => v.lang.toLowerCase() === preferredLang) ??
    local.find(v => v.lang.toLowerCase().startsWith("en")) ??
    local[0]
  );
}

export function probeOfflineSpeechSupport(): OfflineSpeechStatus {
  if (typeof window === "undefined") {
    return {
      available: false,
      engine: "none",
      reason: "Voice synthesis runs only in an active device session.",
    };
  }

  const androidBridge = window.QuestFitSpeech;
  if (androidBridge && typeof androidBridge.getStatusJson === "function") {
    try {
      const parsed = JSON.parse(androidBridge.getStatusJson()) as {
        available?: boolean;
        voiceName?: string;
        reason?: string;
      };
      if (parsed.available) {
        return {
          available: true,
          engine: "android-tts",
          voiceName: parsed.voiceName || "Android offline voice",
          reason: parsed.reason || "Android offline Text-to-Speech ready.",
        };
      }
      return {
        available: false,
        engine: "none",
        reason: parsed.reason || "Install an offline Text-to-Speech voice in Android Settings to enable audio coaching.",
      };
    } catch {
      return {
        available: false,
        engine: "none",
        reason: "Android speech status is unavailable. Visual coaching remains active.",
      };
    }
  }

  const localVoice = pickLocalWebVoice();
  if (localVoice) {
    return {
      available: true,
      engine: "web-speech-local",
      voiceName: localVoice.name,
      reason: `Using offline device voice (${localVoice.name}).`,
    };
  }

  return {
    available: false,
    engine: "none",
    reason: "No offline device voice is installed here. Visual coaching remains active.",
  };
}

export function createDefaultSpeechTransport(): SpeechTransport {
  let utterSeq = 0;
  let activeTimer: ReturnType<typeof setTimeout> | null = null;
  let doneListener: ((ev: Event) => void) | null = null;
  let pendingCallback: (() => void) | null = null;

  const clearPending = () => {
    if (activeTimer !== null) {
      clearTimeout(activeTimer);
      activeTimer = null;
    }
    if (typeof window !== "undefined" && doneListener) {
      window.removeEventListener("questfit-speech-done", doneListener);
      doneListener = null;
    }
    pendingCallback = null;
  };

  return {
    get engine() {
      return probeOfflineSpeechSupport().engine;
    },
    probe: probeOfflineSpeechSupport,
    speak(text, { rate, volume, onEnd }) {
      clearPending();
      const status = probeOfflineSpeechSupport();
      if (!status.available || typeof window === "undefined") {
        onEnd();
        return;
      }

      if (status.engine === "android-tts" && window.QuestFitSpeech?.speak) {
        const id = `qf-tts-${++utterSeq}`;
        pendingCallback = onEnd;
        const finish = () => {
          const cb = pendingCallback;
          clearPending();
          cb?.();
        };
        doneListener = ev => {
          const detail = (ev as CustomEvent<{ id?: string }>).detail;
          if (!detail?.id || detail.id === id) {
            finish();
          }
        };
        window.addEventListener("questfit-speech-done", doneListener);
        // Safety deadline in case an Android OEM TTS engine misses UtteranceProgressListener callback.
        activeTimer = setTimeout(finish, Math.max(2500, Math.min(9000, text.length * 110)));
        try {
          window.QuestFitSpeech.speak(text, rate, volume, id);
        } catch {
          finish();
        }
        return;
      }

      if (status.engine === "web-speech-local" && "speechSynthesis" in window) {
        const voice = pickLocalWebVoice();
        if (!voice) {
          onEnd();
          return;
        }
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.voice = voice;
        utterance.lang = voice.lang;
        utterance.rate = rate;
        utterance.volume = volume;
        pendingCallback = onEnd;
        const finish = () => {
          const cb = pendingCallback;
          clearPending();
          cb?.();
        };
        utterance.onend = finish;
        utterance.onerror = finish;
        activeTimer = setTimeout(finish, Math.max(2500, Math.min(9000, text.length * 110)));
        try {
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(utterance);
        } catch {
          finish();
        }
        return;
      }

      onEnd();
    },
    stop() {
      clearPending();
      if (typeof window === "undefined") return;
      if (window.QuestFitSpeech?.stop) {
        try {
          window.QuestFitSpeech.stop();
        } catch {
          // Ignore native bridge stop errors during teardown.
        }
      }
      if ("speechSynthesis" in window && window.speechSynthesis?.cancel) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore synthesis cancel errors.
        }
      }
    },
  };
}

const MODE_PHRASES: Record<MotivationStyle, { prep: string; encourage: string; setDone: string; workoutDone: string }> = {
  hunter: {
    prep: "Stay sharp and control every rep.",
    encouragement: "Clean pace — stay locked in.",
    encourage: "Clean pace — stay locked in.",
    setDone: "Set cleared cleanly. Reset your breathing.",
    workoutDone: "Session complete. Solid focus today.",
  } as { prep: string; encourage: string; setDone: string; workoutDone: string },
  hero: {
    prep: "Move with steady energy and clean form.",
    encourage: "Strong work — keep building momentum.",
    setDone: "Nice finish on that set. Take a clean breather.",
    workoutDone: "Great effort today. Workout complete.",
  },
  zen: {
    prep: "Breathe steadily and move at an easy, mindful pace.",
    encourage: "Smooth movement, steady breathing.",
    setDone: "Set complete. Let your shoulders relax during rest.",
    workoutDone: "Practice complete. Take a calm breath.",
  },
  scientist: {
    prep: "Focus on controlled range of motion and joint alignment.",
    encourage: "Consistent tempo and alignment observed.",
    setDone: "Set logged. Recover cleanly before the next effort.",
    workoutDone: "All planned exercises logged. Recovery starts now.",
  },
  story: {
    prep: "Step into position and set your pace for this stage.",
    encourage: "Steady progress through this movement.",
    setDone: "Stage set complete. Catch your breath for the next step.",
    workoutDone: "Chapter complete. Strong work across every stage.",
  },
  discipline: {
    prep: "Set your stance. Move with deliberate control.",
    encourage: "Steady form. Hold that tempo.",
    setDone: "Set logged. Prepare for the next round.",
    workoutDone: "Training complete. Solid discipline today.",
  },
};

export function phraseForMode(mode: MotivationStyle | undefined, key: "prep" | "encourage" | "setDone" | "workoutDone"): string {
  const safe = mode && mode in MODE_PHRASES ? mode : "hunter";
  return MODE_PHRASES[safe][key];
}

export function computeRepMilestoneSpeech(
  detectedReps: number,
  targetReps: number | undefined,
  frequency: VoiceCoachFrequency,
  mode?: MotivationStyle,
): { text: string; dedupeKey: string } | null {
  if (detectedReps <= 0) return null;

  if (targetReps && targetReps > 0) {
    const remaining = targetReps - detectedReps;
    if (remaining === 0) {
      return {
        text: `${targetReps} reps reached. ${phraseForMode(mode, "setDone")}`,
        dedupeKey: `rep:target:${targetReps}`,
      };
    }
    if (frequency === "minimal") return null;

    if (remaining === 2 && targetReps >= 5) {
      return { text: "2 reps remaining.", dedupeKey: `rep:rem:2` };
    }
    if (frequency === "detailed" && remaining === 1 && targetReps >= 4) {
      return { text: "1 rep remaining.", dedupeKey: `rep:rem:1` };
    }
    const half = Math.floor(targetReps / 2);
    if (targetReps >= 6 && detectedReps === half) {
      return { text: `Halfway there — ${detectedReps} reps.`, dedupeKey: `rep:half:${half}` };
    }
    const step = frequency === "detailed" ? 3 : 5;
    if (detectedReps % step === 0 && remaining > 2) {
      return { text: `${detectedReps} reps, ${remaining} left.`, dedupeKey: `rep:count:${detectedReps}` };
    }
    return null;
  }

  // Practice mode without target reps
  const step = frequency === "minimal" ? 10 : frequency === "detailed" ? 3 : 5;
  if (detectedReps % step === 0) {
    return { text: `${detectedReps} reps.`, dedupeKey: `rep:free:${detectedReps}` };
  }
  return null;
}

export function createVoiceCoachController(
  transport: SpeechTransport,
  getClockMs: () => number = () => Date.now(),
) {
  let prefs: VoiceCoachPreferences = { ...DEFAULT_VOICE_COACH_PREFS };
  let mode: MotivationStyle = "hunter";
  let activeContextKey = "init";
  let speakingItem: CoachingAnnouncement | null = null;
  let queue: CoachingAnnouncement[] = [];
  const lastSpokenByKey = new Map<string, number>();
  let lastInsufficientSinceMs: number | null = null;

  const isAllowedByPrefs = (kind: CoachingEventKind): boolean => {
    if (!prefs.enabled) return false;
    if (kind === "rep_milestone" && !prefs.repAnnouncements) return false;
    if ((kind === "technique" || kind === "positioning") && !prefs.techniqueFeedback) return false;
    if ((kind === "rest" || kind === "next_exercise") && !prefs.restAnnouncements) return false;
    if (kind === "encouragement" && !prefs.encouragement) return false;

    if (prefs.frequency === "minimal") {
      return (
        kind === "prep" ||
        kind === "positioning" ||
        kind === "rep_milestone" ||
        kind === "set_complete" ||
        kind === "rest" ||
        kind === "next_exercise" ||
        kind === "workout_complete"
      );
    }
    return true;
  };

  const pump = () => {
    if (speakingItem || !prefs.enabled) return;
    queue = queue.filter(item => item.contextKey === activeContextKey);
    if (queue.length === 0) return;

    // Pick highest priority first, keeping FIFO order among equals.
    let bestIdx = 0;
    for (let i = 1; i < queue.length; i++) {
      if (queue[i].priority > queue[bestIdx].priority) bestIdx = i;
    }
    const [next] = queue.splice(bestIdx, 1);
    const now = getClockMs();
    const cooldown = next.minIntervalMs ?? 4000;
    const prevAt = lastSpokenByKey.get(`${next.contextKey}:${next.dedupeKey}`);
    if (prevAt !== undefined && now - prevAt < cooldown) {
      pump();
      return;
    }

    speakingItem = next;
    lastSpokenByKey.set(`${next.contextKey}:${next.dedupeKey}`, now);
    transport.speak(next.text, {
      rate: prefs.rate,
      volume: prefs.volume,
      onEnd: () => {
        if (speakingItem === next) {
          speakingItem = null;
          pump();
        }
      },
    });
  };

  const enqueue = (item: CoachingAnnouncement) => {
    if (!isAllowedByPrefs(item.kind)) return;
    if (item.contextKey !== activeContextKey) return;

    const now = getClockMs();
    const cooldown = item.minIntervalMs ?? 4000;
    const prevAt = lastSpokenByKey.get(`${item.contextKey}:${item.dedupeKey}`);
    if (prevAt !== undefined && now - prevAt < cooldown) return;
    if (speakingItem && speakingItem.dedupeKey === item.dedupeKey && speakingItem.contextKey === item.contextKey) return;
    if (queue.some(q => q.dedupeKey === item.dedupeKey && q.contextKey === item.contextKey)) return;

    // Urgent safety/technique cues interrupt low-priority encouragement cleanly.
    if (speakingItem && item.priority >= 3 && speakingItem.priority <= 1) {
      speakingItem = null;
      transport.stop();
    }

    queue.push(item);
    if (queue.length > 3) {
      // Drop lowest-priority stale queued item to prevent speech buildup.
      let dropIdx = 0;
      for (let i = 1; i < queue.length; i++) {
        if (queue[i].priority < queue[dropIdx].priority) dropIdx = i;
      }
      queue.splice(dropIdx, 1);
    }
    pump();
  };

  const stopAll = () => {
    speakingItem = null;
    queue = [];
    lastInsufficientSinceMs = null;
    transport.stop();
  };

  return {
    updateConfig(nextPrefs: VoiceCoachPreferences, nextMode: MotivationStyle = mode) {
      const wasEnabled = prefs.enabled;
      prefs = normalizeVoiceCoachPrefs(nextPrefs);
      mode = nextMode;
      if (wasEnabled && !prefs.enabled) {
        stopAll();
      }
    },
    getPrefs(): VoiceCoachPreferences {
      return { ...prefs };
    },
    setContext(contextKey: string) {
      if (contextKey === activeContextKey) return;
      activeContextKey = contextKey;
      stopAll();
    },
    announcePrep(exerciseName: string, targetLabel?: string, contextKey = activeContextKey) {
      enqueue({
        kind: "prep",
        text: targetLabel
          ? `Prepare for ${exerciseName}. Target ${targetLabel}. ${phraseForMode(mode, "prep")}`
          : `Prepare for ${exerciseName}. ${phraseForMode(mode, "prep")}`,
        dedupeKey: `prep:${exerciseName}`,
        priority: 2,
        contextKey,
        minIntervalMs: 30_000,
      });
    },
    processFormAndReps(
      obs: FormObservation,
      detectedReps: number,
      targetReps: number | undefined,
      contextKey = activeContextKey,
    ) {
      if (!prefs.enabled || contextKey !== activeContextKey) return;

      // 1. Camera positioning alert when tracking stays insufficient across sustained duration
      if (!obs.reliable || obs.severity === "insufficient") {
        const now = getClockMs();
        lastInsufficientSinceMs = lastInsufficientSinceMs ?? now;
        const waitMs = prefs.frequency === "minimal" ? 3000 : 1200;
        if (now - lastInsufficientSinceMs >= waitMs && obs.cueCode !== "manual_mode") {
          enqueue({
            kind: "positioning",
            text: obs.cue,
            dedupeKey: `pos:${obs.cueCode}`,
            priority: 4,
            contextKey,
            minIntervalMs: prefs.frequency === "minimal" ? 14_000 : 9000,
          });
        }
        return;
      }

      lastInsufficientSinceMs = null;

      // 2. Reliable technique adjustments only (never from low-confidence frames)
      if (obs.severity === "adjust") {
        enqueue({
          kind: "technique",
          text: `${obs.cue}. ${obs.detail}`,
          dedupeKey: `form:${obs.cueCode}`,
          priority: 3,
          contextKey,
          minIntervalMs: prefs.frequency === "detailed" ? 4800 : 7000,
        });
      }

      // 3. Repetition milestones
      const milestone = computeRepMilestoneSpeech(detectedReps, targetReps, prefs.frequency, mode);
      if (milestone) {
        enqueue({
          kind: "rep_milestone",
          text: milestone.text,
          dedupeKey: milestone.dedupeKey,
          priority: 2,
          contextKey,
          minIntervalMs: 60_000,
        });
      } else if (obs.severity === "good" && prefs.frequency !== "minimal") {
        enqueue({
          kind: "encouragement",
          text: phraseForMode(mode, "encourage"),
          dedupeKey: `enc:${obs.cueCode}`,
          priority: 1,
          contextKey,
          minIntervalMs: prefs.frequency === "detailed" ? 12_000 : 20_000,
        });
      }
    },
    announceSetComplete(setNumber: number, contextKey = activeContextKey) {
      enqueue({
        kind: "set_complete",
        text: `Set ${setNumber} confirmed. ${phraseForMode(mode, "setDone")}`,
        dedupeKey: `set_done:${setNumber}`,
        priority: 2,
        contextKey,
        minIntervalMs: 10_000,
      });
    },
    announceRest(seconds: number, nextExerciseName: string | undefined, contextKey = activeContextKey) {
      const nextPart = nextExerciseName ? ` Next exercise: ${nextExerciseName}.` : "";
      enqueue({
        kind: "rest",
        text: `Rest for ${seconds} seconds.${nextPart}`,
        dedupeKey: `rest_start:${seconds}:${nextExerciseName ?? ""}`,
        priority: 2,
        contextKey,
        minIntervalMs: 12_000,
      });
    },
    announceRestCountdown(remainingSec: number, nextExerciseName: string | undefined, contextKey = activeContextKey) {
      if (remainingSec === 10) {
        enqueue({
          kind: "next_exercise",
          text: nextExerciseName ? `10 seconds left. Get ready for ${nextExerciseName}.` : "10 seconds of rest left.",
          dedupeKey: "rest_10s",
          priority: 2,
          contextKey,
          minIntervalMs: 15_000,
        });
      } else if (remainingSec === 30 && prefs.frequency === "detailed") {
        enqueue({
          kind: "rest",
          text: "30 seconds remaining.",
          dedupeKey: "rest_30s",
          priority: 1,
          contextKey,
          minIntervalMs: 20_000,
        });
      }
    },
    announceWorkoutComplete(contextKey = activeContextKey) {
      enqueue({
        kind: "workout_complete",
        text: phraseForMode(mode, "workoutDone"),
        dedupeKey: "workout_complete",
        priority: 2,
        contextKey,
        minIntervalMs: 30_000,
      });
    },
    stopAll,
    getDebugState() {
      return {
        contextKey: activeContextKey,
        speaking: speakingItem?.text ?? null,
        queued: queue.length,
        enabled: prefs.enabled,
      };
    },
  };
}
