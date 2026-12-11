import type { NormalizedLandmark, PoseLandmarker, PoseLandmarkerResult } from "@mediapipe/tasks-vision";

export const VISION_WASM_ROOT = "/vision/wasm";
export const POSE_LANDMARKER_LITE_MODEL_PATH = "/vision/models/pose_landmarker_lite.task";
/** Throttled inference interval (~10.5 Hz) to limit battery drain and thermal load on Android. */
export const DEFAULT_INFERENCE_INTERVAL_MS = 95;
export const MAX_ADAPTIVE_INFERENCE_INTERVAL_MS = 220;

/**
 * Adapts inference cadence on slower Android WebViews so heavy single-frame
 * latency backs off cleanly instead of starving UI rendering or draining battery.
 */
export function computeAdaptiveInferenceInterval(baseIntervalMs: number, lastInferDurationMs: number): number {
  if (!Number.isFinite(lastInferDurationMs) || lastInferDurationMs <= 35) {
    return baseIntervalMs;
  }
  return Math.min(MAX_ADAPTIVE_INFERENCE_INTERVAL_MS, Math.max(baseIntervalMs, Math.round(lastInferDurationMs * 2.2)));
}

export type CameraFacing = "user" | "environment";
export type VisionDelegate = "GPU" | "CPU";
export type TrackingConfidence = "high" | "fair" | "low";

export interface PoseFramingFeedback {
  status: "searching" | "partial" | "adjust" | "ready";
  confidence: TrackingConfidence;
  headline: string;
  detail: string;
  visibleKeypoints: number;
}

export interface OfflinePoseTracker {
  landmarker: PoseLandmarker;
  delegate: VisionDelegate;
  loadMs: number;
  connections: Array<{ start: number; end: number }>;
  detectFrame: (video: HTMLVideoElement, timestampMs: number) => PoseLandmarkerResult | null;
  dispose: () => void;
}

/**
 * Builds strict video-only MediaStreamConstraints.
 * Microphone capture is explicitly disabled (audio: false) for privacy.
 */
export function buildVideoOnlyConstraints(facing: CameraFacing): MediaStreamConstraints {
  return {
    audio: false,
    video: {
      facingMode: { ideal: facing },
      width: { ideal: 480 },
      height: { ideal: 640 },
      frameRate: { ideal: 20, max: 24 },
    },
  };
}

/**
 * Safely stops all media tracks on an active stream so camera hardware turns off immediately.
 */
export function stopCameraStream(stream: MediaStream | null | undefined): number {
  if (!stream) return 0;
  let stopped = 0;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
      stopped += 1;
    } catch {
      // Ignore already-stopped track errors during teardown.
    }
  }
  return stopped;
}

export function classifyCameraError(error: unknown): {
  kind: "denied" | "unavailable" | "in_use" | "unsupported" | "error";
  title: string;
  message: string;
} {
  const name = error && typeof error === "object" && "name" in error ? String((error as { name?: unknown }).name ?? "") : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
    return {
      kind: "denied",
      title: "Camera permission not granted",
      message: "Allow camera access when prompted (or in Android app settings) to preview live posture tracking, or switch to manual tracking.",
    };
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") {
    return {
      kind: "unavailable",
      title: "No compatible camera found",
      message: "This device did not expose the selected camera. Try switching front/rear camera or continue with manual tracking.",
    };
  }
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") {
    return {
      kind: "in_use",
      title: "Camera is busy",
      message: "Another app or session may be using the camera. Close it and retry, or continue manually.",
    };
  }
  return {
    kind: "error",
    title: "Camera unavailable",
    message: "Could not start the camera preview cleanly. Use manual tracking anytime.",
  };
}

function visible(point: NormalizedLandmark | undefined, minVisibility = 0.5): point is NormalizedLandmark {
  if (!point) return false;
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
  return (point.visibility ?? 1) >= minVisibility;
}

// Key indices in MediaPipe Pose Landmarker (33 BlazePose points)
const KEY_UPPER = [0, 11, 12, 13, 14, 15, 16];
const KEY_CORE_TORSO = [11, 12, 23, 24];
const KEY_LOWER = [25, 26, 27, 28];

/**
 * Evaluates normalized 33-point BlazePose landmarks for positioning guidance only.
 * Stage A does not perform rep counting or scoring.
 */
export function analyzePoseFraming(landmarks: NormalizedLandmark[] | undefined): PoseFramingFeedback {
  if (!landmarks || landmarks.length === 0) {
    return {
      status: "searching",
      confidence: "low",
      headline: "Stand inside the camera view",
      detail: "Prop your phone upright about 1.5–2.5 m (5–8 ft) away so your body fits from head to ankles.",
      visibleKeypoints: 0,
    };
  }

  const allKey = [...KEY_UPPER, ...KEY_CORE_TORSO.slice(2), ...KEY_LOWER];
  const visibleAll = allKey.map(i => landmarks[i]).filter(p => visible(p, 0.45));
  const avgVis = visibleAll.length > 0
    ? visibleAll.reduce((acc, p) => acc + (p.visibility ?? 1), 0) / visibleAll.length
    : 0;
  const confidence: TrackingConfidence =
    visibleAll.length >= 9 && avgVis >= 0.72
      ? "high"
      : visibleAll.length >= 5 && avgVis >= 0.52
        ? "fair"
        : "low";
  const torsoCount = KEY_CORE_TORSO.filter(i => visible(landmarks[i], 0.45)).length;
  const lowerCount = KEY_LOWER.filter(i => visible(landmarks[i], 0.45)).length;

  if (visibleAll.length < 4 || torsoCount < 2) {
    return {
      status: "searching",
      confidence: "low",
      headline: "Step into full view",
      detail: "Center your shoulders and hips in good lighting so landmarks lock cleanly.",
      visibleKeypoints: visibleAll.length,
    };
  }

  const xs = visibleAll.map(p => p.x);
  const ys = visibleAll.map(p => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const clipped = minX < 0.05 || maxX > 0.95 || minY < 0.04 || maxY > 0.96;

  if (clipped) {
    return {
      status: "adjust",
      confidence: confidence === "high" ? "fair" : confidence,
      headline: "Step back slightly",
      detail: "Keep a small margin around your head, hands, and feet inside the frame.",
      visibleKeypoints: visibleAll.length,
    };
  }

  if (lowerCount < 2) {
    return {
      status: "partial",
      confidence: confidence === "high" ? "fair" : confidence,
      headline: "Upper body tracked — lower legs out of view",
      detail: "Tilt the camera down slightly or take one step back for squats and lunges.",
      visibleKeypoints: visibleAll.length,
    };
  }

  const spanY = maxY - minY;
  if (spanY < 0.35) {
    return {
      status: "adjust",
      confidence: "fair",
      headline: "Move a step closer",
      detail: "Fill more of the vertical frame so joint angles remain clear.",
      visibleKeypoints: visibleAll.length,
    };
  }

  return {
    status: "ready",
    confidence,
    headline: "Full body framed cleanly",
    detail: "Local 33-point tracking locked cleanly with balanced margins.",
    visibleKeypoints: visibleAll.length,
  };
}

/**
 * Loads the locally bundled MediaPipe Pose Landmarker Lite model with zero cloud requests.
 * Tries GPU WebGL delegate first and falls back automatically to WASM CPU delegate.
 */
export async function createOfflinePoseTracker(): Promise<OfflinePoseTracker> {
  const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
  const visionModule = await import("@mediapipe/tasks-vision");
  const { FilesetResolver, PoseLandmarker } = visionModule;
  const fileset = await FilesetResolver.forVisionTasks(VISION_WASM_ROOT);

  const createWithDelegate = async (delegate: VisionDelegate): Promise<PoseLandmarker> =>
    PoseLandmarker.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: POSE_LANDMARKER_LITE_MODEL_PATH,
        delegate,
      },
      runningMode: "VIDEO",
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
      outputSegmentationMasks: false,
    });

  let landmarker: PoseLandmarker;
  let activeDelegate: VisionDelegate = "GPU";
  try {
    landmarker = await createWithDelegate("GPU");
  } catch {
    activeDelegate = "CPU";
    landmarker = await createWithDelegate("CPU");
  }

  const endedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
  const connections = PoseLandmarker.POSE_CONNECTIONS ?? [];
  let lastTimestamp = -1;
  let disposed = false;

  return {
    landmarker,
    delegate: activeDelegate,
    loadMs: Math.max(1, Math.round(endedAt - startedAt)),
    connections,
    detectFrame(video, timestampMs) {
      if (disposed || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
        return null;
      }
      const monotonicTs = timestampMs > lastTimestamp ? timestampMs : lastTimestamp + 1;
      lastTimestamp = monotonicTs;
      return landmarker.detectForVideo(video, monotonicTs);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      try {
        landmarker.close();
      } catch {
        // Safe cleanup if WASM runtime already terminated.
      }
    },
  };
}

/**
 * Draws detected BlazePose skeleton connections and joints onto a mirrored/unmirrored overlay canvas.
 */
export function drawPoseOverlay(
  canvas: HTMLCanvasElement,
  landmarks: NormalizedLandmark[] | undefined,
  connections: Array<{ start: number; end: number }>,
  mirror: boolean,
  accentColor: string,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!landmarks || landmarks.length === 0) return;

  ctx.save();
  if (mirror) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }

  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(2, canvas.width / 160);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  for (const { start, end } of connections) {
    const a = landmarks[start];
    const b = landmarks[end];
    if (!visible(a, 0.45) || !visible(b, 0.45)) continue;
    ctx.beginPath();
    ctx.moveTo(a.x * canvas.width, a.y * canvas.height);
    ctx.lineTo(b.x * canvas.width, b.y * canvas.height);
    ctx.stroke();
  }

  const dotRadius = Math.max(3, canvas.width / 110);
  ctx.fillStyle = accentColor;
  for (const point of landmarks) {
    if (!visible(point, 0.45)) continue;
    ctx.beginPath();
    ctx.arc(point.x * canvas.width, point.y * canvas.height, dotRadius, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
