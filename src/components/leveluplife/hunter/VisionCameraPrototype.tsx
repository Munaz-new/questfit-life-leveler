import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Camera, CameraOff, CheckCircle2, Pause, Play, RefreshCw, ShieldCheck, SwitchCamera } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  analyzePoseFraming,
  buildVideoOnlyConstraints,
  classifyCameraError,
  computeAdaptiveInferenceInterval,
  createOfflinePoseTracker,
  DEFAULT_INFERENCE_INTERVAL_MS,
  drawPoseOverlay,
  stopCameraStream,
  type CameraFacing,
  type OfflinePoseTracker,
  type PoseFramingFeedback,
  type VisionDelegate,
} from "@/lib/leveluplife/visionPose";

type PrototypePhase = "idle" | "starting" | "active" | "paused" | "denied" | "manual";

const INITIAL_FRAMING: PoseFramingFeedback = {
  status: "searching",
  confidence: "low",
  headline: "Camera standing by",
  detail: "Enable camera preview to test offline body landmark detection.",
  visibleKeypoints: 0,
};

export function VisionCameraPrototype({ onBack }: { onBack: () => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackerRef = useRef<OfflinePoseTracker | null>(null);
  const rafRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const lastAnalyzeRef = useRef(0);

  const [phase, setPhase] = useState<PrototypePhase>("idle");
  const [facing, setFacing] = useState<CameraFacing>("user");
  const [canSwitchCamera, setCanSwitchCamera] = useState(false);
  const [modelStatus, setModelStatus] = useState<"unloaded" | "loading" | "ready" | "error">("unloaded");
  const [delegate, setDelegate] = useState<VisionDelegate | null>(null);
  const [loadMs, setLoadMs] = useState<number | null>(null);
  const [errorInfo, setErrorInfo] = useState<{ title: string; message: string } | null>(null);
  const [framing, setFraming] = useState<PoseFramingFeedback>(INITIAL_FRAMING);
  const [cameraReleasedCount, setCameraReleasedCount] = useState(0);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const releaseCameraOnly = useCallback(() => {
    stopLoop();
    const hadStream = Boolean(streamRef.current);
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
    if (hadStream && mountedRef.current) {
      setCameraReleasedCount(c => c + 1);
    }
  }, [stopLoop]);

  const disposeTracker = useCallback(() => {
    if (trackerRef.current) {
      trackerRef.current.dispose();
      trackerRef.current = null;
    }
  }, []);

  const stopAll = useCallback((nextPhase: PrototypePhase) => {
    releaseCameraOnly();
    if (mountedRef.current) {
      setPhase(nextPhase);
      if (nextPhase === "manual") {
        setFraming({
          status: "ready",
          confidence: "high",
          headline: "Manual tracking active",
          detail: "Camera is off and released. Continue workouts normally with tap-based logging.",
          visibleKeypoints: 0,
        });
      } else if (nextPhase === "paused") {
        setFraming({
          status: "searching",
          confidence: "low",
          headline: "Camera paused",
          detail: "Camera hardware has been released. Resume preview anytime.",
          visibleKeypoints: 0,
        });
      }
    }
  }, [releaseCameraOnly]);

  const startLoop = useCallback((nextFacing: CameraFacing) => {
    stopLoop();
    let lastInferAt = 0;
    let adaptiveIntervalMs = DEFAULT_INFERENCE_INTERVAL_MS;
    const tick = (nowMs: number) => {
      if (!mountedRef.current || !streamRef.current || !videoRef.current) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const tracker = trackerRef.current;

      if (canvas && video.videoWidth > 0 && video.videoHeight > 0) {
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
        }
        if (tracker && nowMs - lastInferAt >= adaptiveIntervalMs) {
          lastInferAt = nowMs;
          try {
            const inferStarted = typeof performance !== "undefined" ? performance.now() : nowMs;
            const result = tracker.detectFrame(video, nowMs);
            const inferMs = Math.max(
              1,
              Math.round((typeof performance !== "undefined" ? performance.now() : nowMs) - inferStarted),
            );
            adaptiveIntervalMs = computeAdaptiveInferenceInterval(DEFAULT_INFERENCE_INTERVAL_MS, inferMs);
            const points = result?.landmarks?.[0];
            const accent =
              typeof window !== "undefined"
                ? getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#006B61"
                : "#006B61";
            drawPoseOverlay(canvas, points, tracker.connections, nextFacing === "user", accent);
            if (nowMs - lastAnalyzeRef.current > 180) {
              lastAnalyzeRef.current = nowMs;
              setFraming(analyzePoseFraming(points));
            }
          } catch {
            // Keep preview running gracefully if a single video frame decode fails.
          }
        }
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
  }, [stopLoop]);

  const startCamera = useCallback(async (requestedFacing: CameraFacing) => {
    setErrorInfo(null);
    setPhase("starting");
    releaseCameraOnly();

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setErrorInfo({
        title: "Camera API unavailable",
        message: "This browser or WebView does not expose camera capture here. Use manual tracking instead.",
      });
      setPhase("denied");
      return;
    }

    let acquiredStream: MediaStream | null = null;
    try {
      acquiredStream = await navigator.mediaDevices.getUserMedia(buildVideoOnlyConstraints(requestedFacing));
      if (!mountedRef.current || document.hidden) {
        stopCameraStream(acquiredStream);
        return;
      }
      streamRef.current = acquiredStream;

      const video = videoRef.current;
      if (video) {
        video.srcObject = acquiredStream;
        await video.play().catch(() => undefined);
      }

      if (navigator.mediaDevices.enumerateDevices) {
        navigator.mediaDevices.enumerateDevices()
          .then(devices => {
            if (!mountedRef.current) return;
            const cams = devices.filter(d => d.kind === "videoinput");
            const mobileUa = /Android|iPhone|iPad/i.test(navigator.userAgent);
            setCanSwitchCamera(cams.length > 1 || mobileUa);
          })
          .catch(() => undefined);
      }

      setFacing(requestedFacing);
      setPhase("active");
      setFraming({
        status: "searching",
        confidence: "low",
        headline: "Stand inside the camera view",
        detail: "Initializing offline body landmark detector...",
        visibleKeypoints: 0,
      });

      if (!trackerRef.current) {
        setModelStatus("loading");
        try {
          const tracker = await createOfflinePoseTracker();
          if (!mountedRef.current || !streamRef.current) {
            tracker.dispose();
            return;
          }
          trackerRef.current = tracker;
          setDelegate(tracker.delegate);
          setLoadMs(tracker.loadMs);
          setModelStatus("ready");
        } catch {
          if (mountedRef.current) {
            setModelStatus("error");
            setFraming({
              status: "partial",
              confidence: "low",
              headline: "Camera preview active (landmark detector unavailable)",
              detail: "Video stays local, or switch to manual tracking anytime.",
              visibleKeypoints: 0,
            });
          }
        }
      } else {
        setModelStatus("ready");
      }

      if (mountedRef.current && streamRef.current) {
        startLoop(requestedFacing);
      }
    } catch (err) {
      stopCameraStream(acquiredStream);
      if (!mountedRef.current) return;
      const classified = classifyCameraError(err);
      setErrorInfo({ title: classified.title, message: classified.message });
      setPhase("denied");
    }
  }, [releaseCameraOnly, startLoop]);

  // Release camera tracks & inference loop automatically when navigating away, tabbing away, or backgrounding Android.
  useEffect(() => {
    mountedRef.current = true;
    const onBackground = () => {
      if (streamRef.current) {
        stopAll("paused");
      }
    };
    const onVisibility = () => {
      if (document.hidden) onBackground();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onBackground);
    window.addEventListener("questfit-app-background", onBackground);
    return () => {
      mountedRef.current = false;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onBackground);
      window.removeEventListener("questfit-app-background", onBackground);
      releaseCameraOnly();
      disposeTracker();
    };
  }, [disposeTracker, releaseCameraOnly, stopAll]);

  const guidanceBadgeClass =
    framing.status === "ready"
      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
      : framing.status === "partial" || framing.status === "adjust"
        ? "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30"
        : "bg-secondary text-secondary-foreground border-border";

  return (
    <div className="space-y-4 pb-24">
      <header className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            stopAll("paused");
            onBack();
          }}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ArrowLeft size={18} aria-hidden="true" />
          Back
        </button>
        <span className="rounded-full border border-border bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">
          Stage A Prototype
        </span>
      </header>

      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">AI Vision Foundation</h1>
        <p className="text-sm text-muted-foreground">
          Camera permission, framing guidance, and offline body landmark verification. Rep counting is not active yet.
        </p>
      </div>

      <section
        aria-label="Camera preview and pose landmarks"
        className="hunter-media-frame relative aspect-[3/4] max-h-[62dvh] w-full overflow-hidden rounded-2xl border border-border"
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          aria-label="Live camera preview"
          className={`h-full w-full object-contain ${facing === "user" ? "-scale-x-100" : ""} ${
            phase === "active" ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
        />
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-contain"
        />

        {phase === "active" && (
          <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
            <span className="rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-xs">
              {modelStatus === "ready"
                ? `Local Pose Lite (${delegate ?? "WASM"}) · ${framing.visibleKeypoints} pts`
                : modelStatus === "loading"
                  ? "Loading offline model…"
                  : "Preview active"}
            </span>
            <span className="rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-xs">
              {facing === "user" ? "Front" : "Rear"}
            </span>
          </div>
        )}

        {phase !== "active" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center text-white">
            {phase === "starting" ? (
              <div className="space-y-2">
                <RefreshCw size={28} aria-hidden="true" className="mx-auto animate-spin text-white/80" />
                <p className="text-sm font-semibold">Starting camera…</p>
                <p className="text-xs text-white/75">Video stays strictly on-device. Microphone is never requested.</p>
              </div>
            ) : phase === "denied" && errorInfo ? (
              <div className="max-w-xs space-y-2">
                <CameraOff size={28} aria-hidden="true" className="mx-auto text-amber-300" />
                <p className="text-base font-semibold">{errorInfo.title}</p>
                <p className="text-xs leading-relaxed text-white/80">{errorInfo.message}</p>
              </div>
            ) : phase === "manual" ? (
              <div className="max-w-xs space-y-2">
                <CheckCircle2 size={28} aria-hidden="true" className="mx-auto text-emerald-300" />
                <p className="text-base font-semibold">Manual tracking mode</p>
                <p className="text-xs leading-relaxed text-white/80">
                  All workouts and Hunter quests remain fully functional with standard tap-based tracking.
                </p>
              </div>
            ) : phase === "paused" ? (
              <div className="max-w-xs space-y-2">
                <Pause size={28} aria-hidden="true" className="mx-auto text-white/80" />
                <p className="text-base font-semibold">Camera paused</p>
                <p className="text-xs leading-relaxed text-white/80">
                  Camera hardware released cleanly ({cameraReleasedCount} teardown{cameraReleasedCount === 1 ? "" : "s"}).
                </p>
              </div>
            ) : (
              <div className="max-w-xs space-y-2">
                <Camera size={28} aria-hidden="true" className="mx-auto text-white/85" />
                <p className="text-base font-semibold">Offline camera check</p>
                <p className="text-xs leading-relaxed text-white/80">
                  Tests local MediaPipe Pose Landmarker Lite body tracking without uploading or storing video.
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      <div role="status" className={`rounded-2xl border p-3.5 text-sm ${guidanceBadgeClass}`}>
        <p className="font-semibold">{framing.headline}</p>
        <p className="mt-0.5 text-xs opacity-90">{framing.detail}</p>
      </div>

      {phase === "active" ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => stopAll("paused")}
            className="min-h-11 flex-1 rounded-xl text-foreground hover:bg-secondary hover:text-secondary-foreground"
          >
            <Pause size={16} aria-hidden="true" className="mr-1.5" />
            Pause camera
          </Button>
          {canSwitchCamera && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void startCamera(facing === "user" ? "environment" : "user")}
              className="min-h-11 flex-1 rounded-xl text-foreground hover:bg-secondary hover:text-secondary-foreground"
            >
              <SwitchCamera size={16} aria-hidden="true" className="mr-1.5" />
              Switch to {facing === "user" ? "rear" : "front"}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            onClick={() => stopAll("manual")}
            className="min-h-11 w-full rounded-xl text-muted-foreground"
          >
            Use manual tracking instead
          </Button>
        </div>
      ) : phase === "manual" ? (
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            onClick={() => void startCamera(facing)}
            className="min-h-12 w-full rounded-full font-semibold"
          >
            <Camera size={16} aria-hidden="true" className="mr-1.5" />
            Enable camera preview
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              stopAll("paused");
              onBack();
            }}
            className="min-h-11 w-full rounded-xl text-foreground hover:bg-secondary hover:text-secondary-foreground"
          >
            Return to QuestFit
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <Button
            type="button"
            disabled={phase === "starting"}
            onClick={() => void startCamera(facing)}
            className="min-h-12 w-full rounded-full text-base font-semibold"
          >
            {phase === "paused" || phase === "denied" ? (
              <Play size={16} aria-hidden="true" className="mr-1.5" />
            ) : (
              <Camera size={16} aria-hidden="true" className="mr-1.5" />
            )}
            {phase === "paused"
              ? "Resume camera preview"
              : phase === "denied"
                ? "Retry camera permission"
                : "Allow camera & test tracking"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => stopAll("manual")}
            className="min-h-11 w-full rounded-xl text-foreground hover:bg-secondary hover:text-secondary-foreground"
          >
            Continue with manual tracking
          </Button>
        </div>
      )}

      <section aria-label="Camera setup and privacy details" className="rounded-2xl border border-border bg-card p-4 text-xs text-muted-foreground space-y-2">
        <div className="flex items-center gap-2 font-semibold text-foreground">
          <ShieldCheck size={15} aria-hidden="true" className="text-primary shrink-0" />
          <span>On-device privacy & positioning guide</span>
        </div>
        <ul className="list-disc space-y-1 pl-4">
          <li>Video frames stay in local memory for live landmark detection and are never saved or uploaded.</li>
          <li>Microphone access is never requested. Camera tracks turn off immediately when paused or closed.</li>
          <li>Prop the phone upright 1.5–2.5 m (5–8 ft) away with your full body visible in even lighting.</li>
          {loadMs !== null && (
            <li className="tabular-nums">
              Offline model loaded in {loadMs} ms ({delegate ?? "WASM"} backend).
            </li>
          )}
        </ul>
      </section>
    </div>
  );
}
