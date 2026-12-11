import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { createFormCoach, type FormObservation } from "./visionFormCoach";
import { analyzePoseFraming, type PoseFramingFeedback, type TrackingConfidence } from "./visionPose";

export type VisionMovementKind = "squat" | "push" | "lunge" | "row" | "plank" | "manual";

export interface MotionAnalysisSnapshot {
  kind: VisionMovementKind;
  reps: number;
  confidence: TrackingConfidence;
  armed: boolean;
  stage: "unarmed" | "ready" | "bottom" | "hold";
  angleDeg: number | null;
  holdAligned: boolean;
  formCue: string;
  formObservation: FormObservation;
  framing: PoseFramingFeedback;
}

const ARM_SETTLE_MS = 450;
const ARM_MIN_FRAMES = 4;
const BOTTOM_DWELL_MS = 120;
const MIN_REP_INTERVAL_MS = 750;
const MAX_TRACK_DROP_MS = 450;
const MIN_JOINT_VIS = 0.52;

const VALIDATED_PUSHUP_IDS = new Set(["push-wall", "push-incline", "push-bw", "push-decline"]);
const VALIDATED_SQUAT_IDS = new Set([
  "squat-bw",
  "squat-goblet",
  "squat-split",
  "gym-squat",
  "gym-dumbbell-squat",
  "gym-bulgarian-split-squat",
]);
const VALIDATED_LUNGE_IDS = new Set(["lunge-bw", "gym-barbell-lunge", "gym-barbell-reverse-lunge"]);
const VALIDATED_ROW_IDS = new Set([
  "pull-towel-row",
  "pull-db-row",
  "pull-band-row",
  "gym-one-arm-dumbbell-row",
]);
const VALIDATED_PLANK_IDS = new Set(["core-plank", "gym-plank-hold"]);

export function movementKindForExercise(exerciseId: string, _pattern?: string): VisionMovementKind {
  const id = exerciseId.toLowerCase();
  if (
    id.includes("curl") ||
    id.includes("bicep") ||
    id.includes("fly") ||
    id.includes("press") ||
    id.includes("upright") ||
    id.includes("raise") ||
    id.includes("extension") ||
    id.includes("side-plank") ||
    id === "core-side"
  ) {
    return "manual";
  }
  if (VALIDATED_PLANK_IDS.has(id)) return "plank";
  if (VALIDATED_LUNGE_IDS.has(id) || id.includes("reverse-lunge")) return "lunge";
  if (VALIDATED_SQUAT_IDS.has(id)) return "squat";
  if (VALIDATED_PUSHUP_IDS.has(id) || id.includes("push-up")) return "push";
  if (VALIDATED_ROW_IDS.has(id)) return "row";
  return "manual";
}

function isPointUsable(pt: NormalizedLandmark | undefined): pt is NormalizedLandmark {
  return Boolean(pt && Number.isFinite(pt.x) && Number.isFinite(pt.y) && (pt.visibility ?? 1) >= MIN_JOINT_VIS);
}

/** Computes the interior vertex angle (0..180 degrees) at B formed by segments BA and BC. */
export function angleDegrees(a: NormalizedLandmark, b: NormalizedLandmark, c: NormalizedLandmark): number | null {
  const bax = a.x - b.x;
  const bay = a.y - b.y;
  const bcx = c.x - b.x;
  const bcy = c.y - b.y;
  const magA = Math.hypot(bax, bay);
  const magC = Math.hypot(bcx, bcy);
  if (magA < 0.015 || magC < 0.015) return null;
  const cos = Math.max(-1, Math.min(1, (bax * bcx + bay * bcy) / (magA * magC)));
  return (Math.acos(cos) * 180) / Math.PI;
}

function bestSideTripletAngle(
  landmarks: NormalizedLandmark[],
  left: [number, number, number],
  right: [number, number, number],
): { angle: number; visScore: number } | null {
  const la = landmarks[left[0]];
  const lb = landmarks[left[1]];
  const lc = landmarks[left[2]];
  const ra = landmarks[right[0]];
  const rb = landmarks[right[1]];
  const rc = landmarks[right[2]];

  const leftOk = isPointUsable(la) && isPointUsable(lb) && isPointUsable(lc);
  const rightOk = isPointUsable(ra) && isPointUsable(rb) && isPointUsable(rc);

  const lAngle = leftOk ? angleDegrees(la, lb, lc) : null;
  const rAngle = rightOk ? angleDegrees(ra, rb, rc) : null;

  const lVis = leftOk ? ((la.visibility ?? 1) + (lb.visibility ?? 1) + (lc.visibility ?? 1)) / 3 : 0;
  const rVis = rightOk ? ((ra.visibility ?? 1) + (rb.visibility ?? 1) + (rc.visibility ?? 1)) / 3 : 0;

  if (lAngle !== null && rAngle !== null) {
    return lVis >= rVis ? { angle: lAngle, visScore: lVis } : { angle: rAngle, visScore: rVis };
  }
  if (lAngle !== null) return { angle: lAngle, visScore: lVis };
  if (rAngle !== null) return { angle: rAngle, visScore: rVis };
  return null;
}

interface RepSpec {
  topDeg: number;
  bottomDeg: number;
  topCue: string;
  bottomCue: string;
  extract: (landmarks: NormalizedLandmark[]) => { angle: number; visScore: number } | null;
}

const REP_SPECS: Record<Exclude<VisionMovementKind, "plank" | "manual">, RepSpec> = {
  squat: {
    topDeg: 158,
    bottomDeg: 112,
    topCue: "Lower smoothly with knees tracking over toes",
    bottomCue: "Drive through heels to stand tall",
    extract: lm => bestSideTripletAngle(lm, [23, 25, 27], [24, 26, 28]),
  },
  lunge: {
    topDeg: 155,
    bottomDeg: 118,
    topCue: "Step back and drop back knee with upright torso",
    bottomCue: "Push through front foot back to standing",
    extract: lm => {
      const l = isPointUsable(lm[23]) && isPointUsable(lm[25]) && isPointUsable(lm[27]) ? angleDegrees(lm[23], lm[25], lm[27]) : null;
      const r = isPointUsable(lm[24]) && isPointUsable(lm[26]) && isPointUsable(lm[28]) ? angleDegrees(lm[24], lm[26], lm[28]) : null;
      if (l !== null && r !== null) {
        const minAngle = Math.min(l, r);
        const lVis = ((lm[23].visibility ?? 1) + (lm[25].visibility ?? 1) + (lm[27].visibility ?? 1)) / 3;
        const rVis = ((lm[24].visibility ?? 1) + (lm[26].visibility ?? 1) + (lm[28].visibility ?? 1)) / 3;
        return { angle: minAngle, visScore: Math.max(lVis, rVis) };
      }
      return bestSideTripletAngle(lm, [23, 25, 27], [24, 26, 28]);
    },
  },
  push: {
    topDeg: 150,
    bottomDeg: 105,
    topCue: "Keep core braced and lower chest with control",
    bottomCue: "Press steadily to full arm lockout",
    extract: lm => bestSideTripletAngle(lm, [11, 13, 15], [12, 14, 16]),
  },
  row: {
    topDeg: 148,
    bottomDeg: 102,
    topCue: "Pull elbows toward hips without shrugging",
    bottomCue: "Lower slowly to full arm extension",
    extract: lm => bestSideTripletAngle(lm, [11, 13, 15], [12, 14, 16]),
  },
};

export interface MotionTracker {
  kind: VisionMovementKind;
  processFrame: (landmarks: NormalizedLandmark[] | undefined, timestampMs: number) => MotionAnalysisSnapshot;
  reset: () => void;
}

/**
 * Creates a conservative, hysteresis-gated repetition/form tracker for Stage B.
 * Requires sustained settle in starting lockout before arming so entering or leaving
 * the camera frame cannot increment false repetitions.
 */
export function createMotionTracker(exerciseId: string, pattern?: string): MotionTracker {
  const kind = movementKindForExercise(exerciseId, pattern);
  const formCoach = createFormCoach(kind, exerciseId);
  let reps = 0;
  let state: "unarmed" | "ready" | "bottom" = "unarmed";
  let smoothedAngle: number | null = null;
  let armStartedAt: number | null = null;
  let armFrames = 0;
  let bottomEnteredAt: number | null = null;
  let lastRepAt = -MIN_REP_INTERVAL_MS;
  let lastValidAt: number | null = null;

  const resetTrackingWindow = () => {
    state = "unarmed";
    smoothedAngle = null;
    armStartedAt = null;
    armFrames = 0;
    bottomEnteredAt = null;
  };

  return {
    kind,
    reset() {
      reps = 0;
      lastRepAt = -MIN_REP_INTERVAL_MS;
      lastValidAt = null;
      resetTrackingWindow();
      formCoach.reset();
    },
    processFrame(landmarks, timestampMs) {
      const framing = analyzePoseFraming(landmarks);

      if (kind === "manual") {
        const formObservation = formCoach.evaluate(landmarks, timestampMs, {
          kind,
          exerciseId,
          repStage: "unarmed",
          confidence: framing.confidence,
          primaryAngleDeg: null,
          framing,
        });
        return {
          kind,
          reps: 0,
          confidence: framing.confidence,
          armed: false,
          stage: "unarmed",
          angleDeg: null,
          holdAligned: false,
          formCue: "Manual tracking active for this movement — tap Complete when done.",
          formObservation,
          framing,
        };
      }

      if (!landmarks || landmarks.length === 0) {
        if (lastValidAt !== null && timestampMs - lastValidAt > MAX_TRACK_DROP_MS) {
          resetTrackingWindow();
        }
        const formObservation = formCoach.evaluate(landmarks, timestampMs, {
          kind,
          exerciseId,
          repStage: kind === "plank" ? "hold" : state,
          confidence: "low",
          primaryAngleDeg: smoothedAngle !== null ? Math.round(smoothedAngle) : null,
          framing,
        });
        return {
          kind,
          reps,
          confidence: "low",
          armed: state !== "unarmed",
          stage: kind === "plank" ? "hold" : state,
          angleDeg: smoothedAngle !== null ? Math.round(smoothedAngle) : null,
          holdAligned: false,
          formCue: "Step into camera frame so tracking can settle cleanly.",
          formObservation,
          framing,
        };
      }

      if (kind === "plank") {
        const line = bestSideTripletAngle(landmarks, [11, 23, 27], [12, 24, 28]);
        if (!line) {
          if (lastValidAt !== null && timestampMs - lastValidAt > MAX_TRACK_DROP_MS) {
            resetTrackingWindow();
          }
          const formObservation = formCoach.evaluate(landmarks, timestampMs, {
            kind,
            exerciseId,
            repStage: "hold",
            confidence: "low",
            primaryAngleDeg: null,
            framing,
          });
          return {
            kind,
            reps: 0,
            confidence: "low",
            armed: false,
            stage: "hold",
            angleDeg: null,
            holdAligned: false,
            formCue: "Place your phone side-on so shoulders, hips, and ankles are visible.",
            formObservation,
            framing,
          };
        }

        lastValidAt = timestampMs;
        smoothedAngle = smoothedAngle === null ? line.angle : smoothedAngle * 0.65 + line.angle * 0.35;

        const shoulder = isPointUsable(landmarks[11]) ? landmarks[11] : landmarks[12];
        const ankle = isPointUsable(landmarks[27]) ? landmarks[27] : landmarks[28];
        const horizontal = Boolean(
          shoulder && ankle && Math.abs(shoulder.x - ankle.x) >= Math.abs(shoulder.y - ankle.y) * 1.15,
        );
        const aligned = horizontal && smoothedAngle >= 150;
        const conf: TrackingConfidence = line.visScore >= 0.72 ? framing.confidence : "fair";
        const formObservation = formCoach.evaluate(landmarks, timestampMs, {
          kind,
          exerciseId,
          repStage: "hold",
          confidence: conf,
          primaryAngleDeg: Math.round(smoothedAngle),
          framing,
        });

        return {
          kind,
          reps: 0,
          confidence: conf,
          armed: true,
          stage: "hold",
          angleDeg: Math.round(smoothedAngle),
          holdAligned: aligned,
          formCue: aligned
            ? "Holding clean plank line — breathe steady."
            : horizontal
              ? "Keep hips level between shoulders and ankles."
              : "Position side-on in plank to track body line.",
          formObservation,
          framing,
        };
      }

      const spec = REP_SPECS[kind];
      const measured = spec.extract(landmarks);
      if (!measured) {
        if (lastValidAt !== null && timestampMs - lastValidAt > MAX_TRACK_DROP_MS) {
          resetTrackingWindow();
        }
        const formObservation = formCoach.evaluate(landmarks, timestampMs, {
          kind,
          exerciseId,
          repStage: state,
          confidence: "low",
          primaryAngleDeg: smoothedAngle !== null ? Math.round(smoothedAngle) : null,
          framing,
        });
        return {
          kind,
          reps,
          confidence: "low",
          armed: state !== "unarmed",
          stage: state,
          angleDeg: smoothedAngle !== null ? Math.round(smoothedAngle) : null,
          holdAligned: false,
          formCue: "Keep target joints visible inside the frame.",
          formObservation,
          framing,
        };
      }

      lastValidAt = timestampMs;
      smoothedAngle = smoothedAngle === null ? measured.angle : smoothedAngle * 0.45 + measured.angle * 0.55;
      const conf: TrackingConfidence = measured.visScore >= 0.72 && framing.confidence === "high"
        ? "high"
        : measured.visScore >= 0.55
          ? "fair"
          : "low";

      let formCue = spec.topCue;

      if (state === "unarmed") {
        // Require starting in extended lockout for ARM_SETTLE_MS & ARM_MIN_FRAMES before arming.
        if (smoothedAngle >= spec.topDeg) {
          armStartedAt = armStartedAt ?? timestampMs;
          armFrames += 1;
          if (armFrames >= ARM_MIN_FRAMES && timestampMs - armStartedAt >= ARM_SETTLE_MS) {
            state = "ready";
            formCue = `Locked in · ${spec.topCue}`;
          } else {
            formCue = "Hold starting position steadily to calibrate…";
          }
        } else {
          armStartedAt = null;
          armFrames = 0;
          formCue = "Stand or lock into starting position to calibrate.";
        }
      } else if (state === "ready") {
        if (smoothedAngle <= spec.bottomDeg) {
          state = "bottom";
          bottomEnteredAt = timestampMs;
          formCue = spec.bottomCue;
        }
      } else if (state === "bottom") {
        formCue = spec.bottomCue;
        const heldBottom = bottomEnteredAt !== null && timestampMs - bottomEnteredAt >= BOTTOM_DWELL_MS;
        if (heldBottom && smoothedAngle >= spec.topDeg) {
          if (timestampMs - lastRepAt >= MIN_REP_INTERVAL_MS) {
            reps += 1;
            lastRepAt = timestampMs;
          }
          state = "ready";
          bottomEnteredAt = null;
          formCue = `Rep ${reps} logged cleanly`;
        }
      }

      const formObservation = formCoach.evaluate(landmarks, timestampMs, {
        kind,
        exerciseId,
        repStage: state,
        confidence: conf,
        primaryAngleDeg: Math.round(smoothedAngle),
        framing,
      });

      return {
        kind,
        reps,
        confidence: conf,
        armed: state !== "unarmed",
        stage: state,
        angleDeg: Math.round(smoothedAngle),
        holdAligned: false,
        formCue,
        formObservation,
        framing,
      };
    },
  };
}
