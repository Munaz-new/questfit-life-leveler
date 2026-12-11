import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Eye, EyeOff, Pause, Play, RefreshCw, SwitchCamera, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FormObservation } from "@/lib/leveluplife/visionFormCoach";
import { createMotionTracker, type MotionAnalysisSnapshot, type MotionTracker } from "@/lib/leveluplife/visionMotion";
import type { createVoiceCoachController, VoiceCoachPreferences } from "@/lib/leveluplife/visionVoiceCoach";
import {
  buildVideoOnlyConstraints,
  classifyCameraError,
  computeAdaptiveInferenceInterval,
  createOfflinePoseTracker,
  DEFAULT_INFERENCE_INTERVAL_MS,
  drawPoseOverlay,
  stopCameraStream,
  type CameraFacing,
  type OfflinePoseTracker,
} from "@/lib/leveluplife/visionPose";
import { VoiceCoachHeaderControls, VoiceCoachSettingsPanel } from "./VoiceCoachControls";

export function WorkoutVisionGuide({
  exerciseId,
  exerciseName,
  pattern,
  currentSet = 1,
  targetReps,
  autoStart = false,
  onSyncReps,
  onObservation,
  voicePrefs,
  onVoicePrefsChange,
  voiceController,
  onClose,
}: {
  exerciseId: string;
  exerciseName: string;
  pattern?: string;
  currentSet?: number;
  targetReps?: number;
  autoStart?: boolean;
  onSyncReps?: (reps: number) => void;
  onObservation?: (observation: FormObservation, detectedReps: number, inferMs?: number) => void;
  voicePrefs?: VoiceCoachPreferences;
  onVoicePrefsChange?: (next: VoiceCoachPreferences) => void;
  voiceController?: ReturnType<typeof createVoiceCoachController>;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const didAutoStartRef = useRef(false);
  const poseRef = useRef<OfflinePoseTracker | null>(null);
  const motionRef = useRef<MotionTracker>(createMotionTracker(exerciseId, pattern));
  const rafRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const lastUiSyncRef = useRef(0);
  const lastRepsRef = useRef(0);
  const adaptiveIntervalRef = useRef(DEFAULT_INFERENCE_INTERVAL_MS);
  const showSkeletonRef = useRef(true);
  const onObservationRef = useRef(onObservation);
  onObservationRef.current = onObservation;
  const voiceControllerRef = useRef(voiceController);
  voiceControllerRef.current = voiceController;
  const targetRepsRef = useRef(targetReps);
  targetRepsRef.current = targetReps;

  const [status, setStatus] = useState<"idle" | "starting" | "active" | "paused" | "denied">("idle");
  const [facing, setFacing] = useState<CameraFacing>("user");
  const [canSwitchCamera, setCanSwitchCamera] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [voiceSettingsOpen, setVoiceSettingsOpen] = useState(false);
  const [modelReady, setModelReady] = useState<"unloaded" | "loading" | "ready" | "error">("unloaded");
  const [errorInfo, setErrorInfo] = useState<{ title: string; message: string } | null>(null);
  const [snapshot, setSnapshot] = useState<MotionAnalysisSnapshot>(() =>
    motionRef.current.processFrame(undefined, 0),
  );

  useEffect(() => {
    showSkeletonRef.current = showSkeleton;
    if (!showSkeleton && canvasRef.current) {
      const ctx = canvasRef.current.getContext("2d");
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  }, [showSkeleton]);

  useEffect(() => {
    motionRef.current = createMotionTracker(exerciseId, pattern);
    lastRepsRef.current = 0;
    lastUiSyncRef.current = 0;
    setSnapshot(motionRef.current.processFrame(undefined, 0));
  }, [exerciseId, pattern, currentSet]);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const releaseCamera = useCallback(() => {
    stopLoop();
    stopCameraStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext("2d");
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  }, [stopLoop]);

  const startLoop = useCallback((nextFacing: CameraFacing) => {
    stopLoop();
    let lastInferAt = 0;
    const tick = (nowMs: number) => {
      if (!mountedRef.current || !streamRef.current || !videoRef.current) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const tracker = poseRef.current;

      if (canvas && video.videoWidth > 0 && video.videoHeight > 0) {
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
        }
        if (tracker && nowMs - lastInferAt >= adaptiveIntervalRef.current) {
          lastInferAt = nowMs;
          try {
            const inferStarted = typeof performance !== "undefined" ? performance.now() : nowMs;
            const result = tracker.detectFrame(video, nowMs);
            const inferMs = Math.max(
              1,
              Math.round((typeof performance !== "undefined" ? performance.now() : nowMs) - inferStarted),
            );
            adaptiveIntervalRef.current = computeAdaptiveInferenceInterval(DEFAULT_INFERENCE_INTERVAL_MS, inferMs);
            const points = result?.landmarks?.[0];
            if (showSkeletonRef.current) {
              const accent =
                typeof window !== "undefined"
                  ? getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#006B61"
                  : "#006B61";
              drawPoseOverlay(canvas, points, tracker.connections, nextFacing === "user", accent);
            }
            const next = motionRef.current.processFrame(points, nowMs);
            onObservationRef.current?.(next.formObservation, next.reps, inferMs);
            voiceControllerRef.current?.processFormAndReps(
              next.formObservation,
              next.reps,
              targetRepsRef.current,
            );
            if (nowMs - lastUiSyncRef.current >= 140 || next.reps !== lastRepsRef.current) {
              lastUiSyncRef.current = nowMs;
              lastRepsRef.current = next.reps;
              setSnapshot(next);
            }
          } catch {
            // Keep workout uninterrupted if a frame read fails.
          }
        }
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
  }, [stopLoop]);

  const startCamera = useCallback(async (nextFacing: CameraFacing) => {
    setErrorInfo(null);
    setStatus("starting");
    releaseCamera();

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setErrorInfo({
        title: "Camera unavailable here",
        message: "Manual workout controls stay active below.",
      });
      setStatus("denied");
      return;
    }

    let acquired: MediaStream | null = null;
    try {
      acquired = await navigator.mediaDevices.getUserMedia(buildVideoOnlyConstraints(nextFacing));
      if (!mountedRef.current || document.hidden) {
        stopCameraStream(acquired);
        return;
      }
      streamRef.current = acquired;
      if (videoRef.current) {
        videoRef.current.srcObject = acquired;
        await videoRef.current.play().catch(() => undefined);
      }

      if (navigator.mediaDevices.enumerateDevices) {
        navigator.mediaDevices.enumerateDevices()
          .then(list => {
            if (!mountedRef.current) return;
            const cams = list.filter(d => d.kind === "videoinput");
            setCanSwitchCamera(cams.length > 1 || /Android|iPhone|iPad/i.test(navigator.userAgent));
          })
          .catch(() => undefined);
      }

      setFacing(nextFacing);
      setStatus("active");

      if (!poseRef.current) {
        setModelReady("loading");
        try {
          const tracker = await createOfflinePoseTracker();
          if (!mountedRef.current || !streamRef.current) {
            tracker.dispose();
            return;
          }
          poseRef.current = tracker;
          setModelReady("ready");
        } catch {
          if (mountedRef.current) setModelReady("error");
        }
      } else {
        setModelReady("ready");
      }

      if (mountedRef.current && streamRef.current) {
        startLoop(nextFacing);
      }
    } catch (err) {
      stopCameraStream(acquired);
      if (!mountedRef.current) return;
      const info = classifyCameraError(err);
      setErrorInfo({ title: info.title, message: info.message });
      setStatus("denied");
    }
  }, [releaseCamera, startLoop]);

  useEffect(() => {
    mountedRef.current = true;
    const handleBg = () => {
      if (streamRef.current) {
        releaseCamera();
        setStatus("paused");
      }
    };
    const handleVisibility = () => {
      if (document.hidden) handleBg();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handleBg);
    window.addEventListener("questfit-app-background", handleBg);
    return () => {
      mountedRef.current = false;
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handleBg);
      window.removeEventListener("questfit-app-background", handleBg);
      releaseCamera();
      if (poseRef.current) {
        poseRef.current.dispose();
        poseRef.current = null;
      }
    };
  }, [releaseCamera]);

  useEffect(() => {
    if (autoStart && !didAutoStartRef.current) {
      didAutoStartRef.current = true;
      void startCamera("user");
    }
  }, [autoStart, startCamera]);

  const confidenceLabel =
    snapshot.confidence === "high"
      ? "Confidence: High"
      : snapshot.confidence === "fair"
        ? "Confidence: Fair"
        : "Confidence: Low";

  const obs = snapshot.formObservation;
  const feedbackToneClass =
    obs.severity === "good"
      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
      : obs.severity === "adjust"
        ? "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
        : obs.severity === "stop"
          ? "border-destructive/35 bg-destructive/10 text-destructive"
          : "border-border bg-secondary/45 text-muted-foreground";

  return (
    <section
      aria-label={`Camera form guide for ${exerciseName}`}
      className="rounded-2xl border border-border bg-card p-3.5 text-card-foreground space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Camera size={15} aria-hidden="true" className="text-primary shrink-0" />
          <span className="truncate text-xs font-semibold">AI Form Coach (Offline)</span>
        </div>
        <div className="flex flex-wrap items-center gap-1 shrink-0">
          {voicePrefs && onVoicePrefsChange && (
            <VoiceCoachHeaderControls
              prefs={voicePrefs}
              onChange={onVoicePrefsChange}
              settingsOpen={voiceSettingsOpen}
              onToggleSettings={() => setVoiceSettingsOpen(o => !o)}
            />
          )}
          <button
            type="button"
            role="switch"
            aria-checked={showSkeleton}
            aria-label="Toggle skeleton overlay"
            onClick={() => setShowSkeleton(prev => !prev)}
            className={`inline-flex min-h-9 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
              showSkeleton
                ? "border-primary/35 bg-primary/10 text-foreground"
                : "border-border bg-card text-muted-foreground"
            }`}
          >
            {showSkeleton ? <Eye size={13} aria-hidden="true" /> : <EyeOff size={13} aria-hidden="true" />}
            <span>Skeleton</span>
          </button>
          <button
            type="button"
            aria-label="Close camera form guide"
            onClick={() => {
              releaseCamera();
              voiceControllerRef.current?.stopAll();
              onClose();
            }}
            className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {voiceSettingsOpen && voicePrefs && onVoicePrefsChange && (
        <VoiceCoachSettingsPanel prefs={voicePrefs} onChange={onVoicePrefsChange} />
      )}

      <div className="hunter-media-frame relative aspect-[4/3] max-h-[34dvh] w-full overflow-hidden rounded-xl border border-border">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          aria-label="Workout camera preview"
          className={`h-full w-full object-contain ${facing === "user" ? "-scale-x-100" : ""} ${
            status === "active" ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
        />
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 h-full w-full object-contain ${
            showSkeleton ? "opacity-100" : "opacity-0"
          }`}
        />

        {status === "active" ? (
          <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex items-center justify-between gap-2">
            <span className="rounded-full bg-black/75 px-2.5 py-0.5 text-[11px] font-medium text-white">
              {modelReady === "ready" ? confidenceLabel : modelReady === "loading" ? "Loading model…" : "Preview only"}
            </span>
            {snapshot.kind !== "manual" && snapshot.kind !== "plank" && (
              <span className="rounded-full bg-black/75 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-white">
                Camera: {snapshot.reps}{targetReps ? ` / ${targetReps}` : ""}
              </span>
            )}
            {snapshot.kind === "plank" && (
              <span className="rounded-full bg-black/75 px-2.5 py-0.5 text-[11px] font-medium text-white">
                {snapshot.holdAligned ? "Line steady" : "Adjust plank"}
              </span>
            )}
          </div>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center text-white">
            {status === "starting" ? (
              <RefreshCw size={22} aria-hidden="true" className="animate-spin text-white/80" />
            ) : status === "denied" && errorInfo ? (
              <div className="space-y-1">
                <CameraOff size={22} aria-hidden="true" className="mx-auto text-amber-300" />
                <p className="text-xs font-semibold">{errorInfo.title}</p>
                <p className="text-[11px] text-white/80">{errorInfo.message}</p>
              </div>
            ) : (
              <div className="space-y-1">
                <Camera size={22} aria-hidden="true" className="mx-auto text-white/85" />
                <p className="text-xs font-semibold">
                  {status === "paused" ? "Camera paused & released" : "Optional local rep check (~10 fps)"}
                </p>
                <p className="text-[11px] text-white/75">
                  Manual Complete Set always works. Frames never leave this device.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${feedbackToneClass}`}>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="font-semibold text-foreground">{obs.cue}</p>
          <p className="text-[11px] leading-snug opacity-90">{obs.detail}</p>
        </div>
        {status === "active" && snapshot.kind !== "manual" && snapshot.kind !== "plank" && onSyncReps && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onSyncReps(snapshot.reps)}
            className="min-h-10 shrink-0 rounded-full px-3 text-xs font-semibold"
          >
            Sync {snapshot.reps} {snapshot.reps === 1 ? "rep" : "reps"}
          </Button>
        )}
      </div>
      {obs.safetyNote && (
        <p className="text-[11px] leading-relaxed text-muted-foreground">{obs.safetyNote}</p>
      )}

      <div className="flex flex-wrap gap-2">
        {status === "active" ? (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                releaseCamera();
                voiceControllerRef.current?.stopAll();
                setStatus("paused");
              }}
              className="min-h-10 flex-1 rounded-xl text-xs text-foreground hover:bg-secondary hover:text-secondary-foreground"
            >
              <Pause size={14} aria-hidden="true" className="mr-1" />
              Pause camera
            </Button>
            {canSwitchCamera && (
              <Button
                type="button"
                variant="outline"
                onClick={() => void startCamera(facing === "user" ? "environment" : "user")}
                className="min-h-10 rounded-xl px-3 text-xs text-foreground hover:bg-secondary hover:text-secondary-foreground"
              >
                <SwitchCamera size={14} aria-hidden="true" className="mr-1" />
                {facing === "user" ? "Rear" : "Front"}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                motionRef.current.reset();
                setSnapshot(motionRef.current.processFrame(undefined, 0));
              }}
              className="min-h-10 rounded-xl px-3 text-xs text-muted-foreground"
            >
              Reset count
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="secondary"
            disabled={status === "starting"}
            onClick={() => void startCamera(facing)}
            className="min-h-10 flex-1 rounded-xl text-xs font-semibold"
          >
            <Play size={14} aria-hidden="true" className="mr-1.5" />
            {status === "paused" ? "Resume camera" : status === "denied" ? "Retry camera" : "Enable camera"}
          </Button>
        )}
      </div>
    </section>
  );
}
