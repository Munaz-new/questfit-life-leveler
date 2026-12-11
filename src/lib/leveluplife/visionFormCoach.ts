import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { PoseFramingFeedback, TrackingConfidence } from "./visionPose";

export type CoachMovementKind = "squat" | "push" | "lunge" | "row" | "plank" | "manual";
export type FormSeverity = "good" | "adjust" | "insufficient" | "stop";
export type CameraViewAngle = "side" | "oblique" | "front" | "unknown";
export type MovementPhase = "setup" | "eccentric" | "bottom" | "concentric" | "hold" | "unknown";

export interface FormObservation {
  severity: FormSeverity;
  cue: string;
  detail: string;
  cueCode: string;
  viewAngle: CameraViewAngle;
  phase: MovementPhase;
  reliable: boolean;
  safetyNote?: string;
}

export interface FormCoachContext {
  kind: CoachMovementKind;
  exerciseId: string;
  repStage: "unarmed" | "ready" | "bottom" | "hold";
  confidence: TrackingConfidence;
  primaryAngleDeg: number | null;
  framing: PoseFramingFeedback;
}

export interface FormSessionAccumulator {
  evaluatedFrames: number;
  reliableFrames: number;
  cueCounts: Record<string, { cue: string; severity: FormSeverity; count: number }>;
}

export interface SessionTechniqueSummary {
  enoughData: boolean;
  detectedReps: number;
  confirmedReps: number | null;
  topCue: string;
  trackingCoveragePct: number | null;
  coverageLabel: string;
  focusAreas: string[];
  safetyReminder: string;
}

const MIN_LANDMARK_VIS = 0.52;
const PERSIST_DURATION_MS = 480;
const PERSIST_MIN_FRAMES = 4;
const CUE_COOLDOWN_MS = 2200;
const TRACK_LOSS_RESET_MS = 500;
const FAST_SPEED_DEG_PER_SEC = 240;
const MIN_RELIABLE_SUMMARY_FRAMES = 6;
const SAFETY_PAIN_NOTE = "Stop if you feel joint or sharp pain — AI guidance never replaces listening to your body.";

function usable(pt: NormalizedLandmark | undefined, minVis = MIN_LANDMARK_VIS): pt is NormalizedLandmark {
  return Boolean(pt && Number.isFinite(pt.x) && Number.isFinite(pt.y) && (pt.visibility ?? 1) >= minVis);
}

function interiorAngle(a: NormalizedLandmark, b: NormalizedLandmark, c: NormalizedLandmark): number | null {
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

function midpoint(a: NormalizedLandmark | undefined, b: NormalizedLandmark | undefined): NormalizedLandmark | null {
  const aOk = usable(a);
  const bOk = usable(b);
  if (aOk && bOk) {
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      z: ((a.z ?? 0) + (b.z ?? 0)) / 2,
      visibility: ((a.visibility ?? 1) + (b.visibility ?? 1)) / 2,
    };
  }
  if (aOk) return a;
  if (bOk) return b;
  return null;
}

function pickClearSide(landmarks: NormalizedLandmark[]): "left" | "right" | null {
  const lScore = [11, 13, 15, 23, 25, 27].reduce((acc, idx) => acc + (usable(landmarks[idx]) ? (landmarks[idx]?.visibility ?? 1) : 0), 0);
  const rScore = [12, 14, 16, 24, 26, 28].reduce((acc, idx) => acc + (usable(landmarks[idx]) ? (landmarks[idx]?.visibility ?? 1) : 0), 0);
  if (lScore < 1.6 && rScore < 1.6) return null;
  return lScore >= rScore ? "left" : "right";
}

function torsoPitchFromVerticalDeg(shoulder: NormalizedLandmark, hip: NormalizedLandmark): number {
  const dx = Math.abs(shoulder.x - hip.x);
  const dy = Math.abs(hip.y - shoulder.y);
  return (Math.atan2(dx, Math.max(0.01, dy)) * 180) / Math.PI;
}

function estimateTorsoScale(landmarks: NormalizedLandmark[]): number | null {
  const shoulder = midpoint(landmarks[11], landmarks[12]);
  const hip = midpoint(landmarks[23], landmarks[24]);
  if (!shoulder || !hip) return null;
  const dist = Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y);
  return dist >= 0.045 ? dist : null;
}

/**
 * Estimates camera perspective using normalized shoulder separation relative to torso length,
 * remaining independent of tall vs short body proportions or distance from the lens.
 */
export function estimateCameraViewAngle(landmarks: NormalizedLandmark[]): CameraViewAngle {
  const torso = estimateTorsoScale(landmarks);
  if (!torso) return "unknown";
  const ls = landmarks[11];
  const rs = landmarks[12];
  const lh = landmarks[23];
  const rh = landmarks[24];
  const bothShoulders = usable(ls) && usable(rs);
  const bothHips = usable(lh) && usable(rh);

  if (!bothShoulders && !bothHips) {
    // Only one lateral chain clearly visible typically indicates a clean side profile.
    return pickClearSide(landmarks) ? "side" : "unknown";
  }

  const shoulderRatio = bothShoulders ? Math.abs(ls.x - rs.x) / torso : 0;
  const hipRatio = bothHips ? Math.abs(lh.x - rh.x) / torso : 0;
  const widthRatio = bothShoulders && bothHips ? Math.max(shoulderRatio, hipRatio * 1.1) : Math.max(shoulderRatio, hipRatio);

  if (widthRatio < 0.36) return "side";
  if (widthRatio < 0.56) return "oblique";
  return "front";
}

function signedLineOffsetNormalized(
  shoulder: NormalizedLandmark,
  hip: NormalizedLandmark,
  ankle: NormalizedLandmark,
  torsoScale: number,
): number {
  const spanX = ankle.x - shoulder.x;
  const t = Math.abs(spanX) > 0.03 ? (hip.x - shoulder.x) / spanX : 0.5;
  const clampedT = Math.max(0.15, Math.min(0.85, t));
  const expectedY = shoulder.y + (ankle.y - shoulder.y) * clampedT;
  // Positive means hip sits lower in screen space (sagging toward floor).
  return (hip.y - expectedY) / torsoScale;
}

interface CandidateCue {
  severity: FormSeverity;
  cueCode: string;
  cue: string;
  detail: string;
  reliable: boolean;
}

/**
 * Creates a reusable Stage C intelligent form coach that consumes the exact same
 * MediaPipe landmark stream as Stage B rep counting without mutating rep totals.
 */
export function createFormCoach(kind: CoachMovementKind, exerciseId: string) {
  const isTowelRow = exerciseId.toLowerCase().includes("towel");
  const equipmentSafetyNote = isTowelRow
    ? "Check that your towel, door, or anchor is secure before pulling — camera tracking cannot inspect hardware safety."
    : undefined;

  let smoothedLineAngle: number | null = null;
  let smoothedTorsoPitch: number | null = null;
  let smoothedPrimaryAngle: number | null = null;
  let prevAngle: number | null = null;
  let prevAngleTs: number | null = null;
  let smoothedAngularSpeed = 0;

  // Row torso swing window & squat/lunge excursion tracking
  let rowTorsoSamples: number[] = [];
  let minPhaseAngle: number | null = null;
  let lastValidTs: number | null = null;

  // Persistence & cooldown state
  let pendingCode: string | null = null;
  let pendingSinceTs: number | null = null;
  let pendingFrames = 0;
  let activeCue: CandidateCue | null = null;
  let activeCueSinceTs = 0;
  let lastEvalAt: number | null = null;

  const ema = (prev: number | null, next: number, alpha = 0.45): number =>
    prev === null ? next : prev * (1 - alpha) + next * alpha;

  const resetTransient = () => {
    smoothedLineAngle = null;
    smoothedTorsoPitch = null;
    smoothedPrimaryAngle = null;
    prevAngle = null;
    prevAngleTs = null;
    smoothedAngularSpeed = 0;
    rowTorsoSamples = [];
    minPhaseAngle = null;
    pendingCode = null;
    pendingSinceTs = null;
    pendingFrames = 0;
    activeCue = null;
  };

  const resolvePhase = (ctx: FormCoachContext, angleDeg: number | null): MovementPhase => {
    if (ctx.kind === "plank") return "hold";
    if (ctx.repStage === "unarmed") return "setup";
    if (ctx.repStage === "bottom") return "bottom";
    if (angleDeg !== null && prevAngle !== null) {
      if (angleDeg < prevAngle - 3) return "eccentric";
      if (angleDeg > prevAngle + 3) return "concentric";
    }
    return ctx.repStage === "ready" ? "setup" : "unknown";
  };

  const stabilizeCandidate = (candidate: CandidateCue, timestampMs: number): CandidateCue => {
    if (!candidate.reliable || candidate.severity === "insufficient" || candidate.severity === "stop") {
      pendingCode = null;
      pendingSinceTs = null;
      pendingFrames = 0;
      if (!candidate.reliable) {
        activeCue = null;
      }
      return candidate;
    }

    if (candidate.severity === "good") {
      pendingCode = null;
      pendingSinceTs = null;
      pendingFrames = 0;
      if (activeCue && activeCue.severity === "adjust" && timestampMs - activeCueSinceTs < CUE_COOLDOWN_MS) {
        return activeCue;
      }
      activeCue = candidate;
      activeCueSinceTs = timestampMs;
      return candidate;
    }

    // Deviation ("adjust") must persist across multiple frames & minimum duration so noisy frames don't trigger alerts.
    if (pendingCode !== candidate.cueCode) {
      pendingCode = candidate.cueCode;
      pendingSinceTs = timestampMs;
      pendingFrames = 1;
    } else {
      pendingFrames += 1;
    }

    const persistedMs = pendingSinceTs !== null ? timestampMs - pendingSinceTs : 0;
    if (pendingFrames < PERSIST_MIN_FRAMES || persistedMs < PERSIST_DURATION_MS) {
      if (activeCue && timestampMs - activeCueSinceTs < CUE_COOLDOWN_MS) {
        return activeCue;
      }
      return {
        severity: "good",
        cueCode: "good_alignment",
        cue: "Good alignment",
        detail: "Checking steady movement across consecutive frames.",
        reliable: true,
      };
    }

    if (
      activeCue &&
      activeCue.severity === "adjust" &&
      activeCue.cueCode !== candidate.cueCode &&
      timestampMs - activeCueSinceTs < CUE_COOLDOWN_MS
    ) {
      return activeCue;
    }

    if (!activeCue || activeCue.cueCode !== candidate.cueCode) {
      activeCueSinceTs = timestampMs;
    }
    activeCue = candidate;
    return candidate;
  };

  return {
    reset() {
      lastValidTs = null;
      lastEvalAt = null;
      resetTransient();
    },

    evaluate(landmarks: NormalizedLandmark[] | undefined, timestampMs: number, ctx: FormCoachContext): FormObservation {
      const side = landmarks ? pickClearSide(landmarks) : null;
      const viewAngle = landmarks ? estimateCameraViewAngle(landmarks) : "unknown";
      const phase = resolvePhase(ctx, ctx.primaryAngleDeg);

      if (kind === "manual") {
        return {
          severity: "insufficient",
          cueCode: "manual_mode",
          cue: "Manual form pace",
          detail: "Automatic camera form feedback is not calibrated for this movement.",
          viewAngle: "unknown",
          phase: "unknown",
          reliable: false,
          safetyNote: SAFETY_PAIN_NOTE,
        };
      }

      if (!landmarks || landmarks.length === 0 || ctx.framing.status === "searching") {
        if (lastValidTs !== null && timestampMs - lastValidTs > TRACK_LOSS_RESET_MS) {
          resetTransient();
        }
        return {
          severity: "insufficient",
          cueCode: "move_into_frame",
          cue: "Move fully into the camera frame",
          detail: "Step back slightly so your target joints are clearly visible.",
          viewAngle: "unknown",
          phase: "unknown",
          reliable: false,
          safetyNote: equipmentSafetyNote ?? SAFETY_PAIN_NOTE,
        };
      }

      const torso = estimateTorsoScale(landmarks);
      if (!torso || ctx.confidence === "low" || !side) {
        if (lastValidTs !== null && timestampMs - lastValidTs > TRACK_LOSS_RESET_MS) {
          resetTransient();
        }
        return {
          severity: "insufficient",
          cueCode: "low_confidence",
          cue: "Move fully into the camera frame",
          detail: "Hold still briefly or improve lighting so joints track steadily.",
          viewAngle,
          phase,
          reliable: false,
          safetyNote: equipmentSafetyNote ?? SAFETY_PAIN_NOTE,
        };
      }

      lastValidTs = timestampMs;
      const sIdx = side === "left" ? 11 : 12;
      const eIdx = side === "left" ? 13 : 14;
      const hIdx = side === "left" ? 23 : 24;
      const kIdx = side === "left" ? 25 : 26;
      const aIdx = side === "left" ? 27 : 28;

      const shoulder = landmarks[sIdx];
      const elbow = landmarks[eIdx];
      const hip = landmarks[hIdx];
      const knee = landmarks[kIdx];
      const ankle = landmarks[aIdx];

      if (ctx.primaryAngleDeg !== null) {
        smoothedPrimaryAngle = ema(smoothedPrimaryAngle, ctx.primaryAngleDeg, 0.75);
        if (prevAngle !== null && prevAngleTs !== null && timestampMs > prevAngleTs) {
          const dtSec = (timestampMs - prevAngleTs) / 1000;
          if (dtSec > 0.02 && dtSec < 0.8) {
            const instVel = Math.abs(smoothedPrimaryAngle - prevAngle) / dtSec;
            // Peak-biased decay prevents brief zero-velocity turnarounds from resetting rushed cadence detection.
            smoothedAngularSpeed =
              instVel > smoothedAngularSpeed
                ? smoothedAngularSpeed * 0.35 + instVel * 0.65
                : smoothedAngularSpeed * 0.88 + instVel * 0.12;
          }
        }
        prevAngle = smoothedPrimaryAngle;
        prevAngleTs = timestampMs;
      }

      if (lastEvalAt !== null && timestampMs - lastEvalAt > 1500) {
        rowTorsoSamples = [];
      }
      lastEvalAt = timestampMs;

      let candidate: CandidateCue = {
        severity: "good",
        cueCode: "good_alignment",
        cue: "Good alignment",
        detail: "Movement looks steady and balanced.",
        reliable: true,
      };

      if (kind === "plank" || kind === "push") {
        if (!usable(shoulder) || !usable(hip) || !usable(ankle)) {
          return {
            severity: "insufficient",
            cueCode: "need_side_full_body",
            cue: "Try a side-view camera position",
            detail: "Keep shoulders, hips, and ankles inside the frame to evaluate alignment.",
            viewAngle,
            phase,
            reliable: false,
            safetyNote: SAFETY_PAIN_NOTE,
          };
        }
        const horizontal = Math.abs(shoulder.x - ankle.x) >= Math.abs(shoulder.y - ankle.y) * 1.1;
        if (!horizontal) {
          const suspended = stabilizeCandidate(
            {
              severity: "insufficient",
              cueCode: "awaiting_horizontal",
              cue: kind === "plank" ? "Try a side-view camera position" : "Move into push-up position to track form",
              detail: "Alignment feedback begins once your body is positioned horizontally side-on.",
              reliable: false,
            },
            timestampMs,
          );
          return { ...suspended, viewAngle, phase, safetyNote: SAFETY_PAIN_NOTE };
        }
        if (viewAngle === "front") {
          return {
            severity: "insufficient",
            cueCode: "try_side_view",
            cue: "Try a side-view camera position",
            detail: "A side angle lets us check hip and back alignment accurately.",
            viewAngle,
            phase,
            reliable: false,
            safetyNote: SAFETY_PAIN_NOTE,
          };
        }

        const line = interiorAngle(shoulder, hip, ankle);
        if (line !== null) {
          smoothedLineAngle = ema(smoothedLineAngle, line);
          const hipOffset = signedLineOffsetNormalized(shoulder, hip, ankle, torso);
          if (smoothedLineAngle < 154 && hipOffset > 0.085) {
            candidate = {
              severity: "adjust",
              cueCode: "keep_hips_level_sag",
              cue: "Keep your hips level",
              detail: "Brace gently through your midsection so hips do not sag toward the floor.",
              reliable: true,
            };
          } else if (smoothedLineAngle < 152 && hipOffset < -0.085) {
            candidate = {
              severity: "adjust",
              cueCode: "keep_hips_level_pike",
              cue: "Keep your hips level",
              detail: "Lower hips slightly so shoulders, hips, and heels form one steady line.",
              reliable: true,
            };
          } else if (kind === "push" && smoothedAngularSpeed > FAST_SPEED_DEG_PER_SEC) {
            candidate = {
              severity: "adjust",
              cueCode: "controlled_tempo",
              cue: "Maintain a controlled movement",
              detail: "Lower and press steadily rather than rushing through the rep.",
              reliable: true,
            };
          } else if (kind === "push" && ctx.repStage === "bottom" && (smoothedPrimaryAngle ?? 180) > 120) {
            candidate = {
              severity: "adjust",
              cueCode: "push_range",
              cue: "Lower comfortably with bent elbows",
              detail: "Use an incline or knee variation anytime to keep clean range of motion.",
              reliable: true,
            };
          }
        }
      } else if (kind === "squat") {
        if (!usable(shoulder) || !usable(hip) || !usable(knee) || !usable(ankle)) {
          return {
            severity: "insufficient",
            cueCode: "squat_full_body",
            cue: "Move fully into the camera frame",
            detail: "Keep shoulders, hips, knees, and ankles visible.",
            viewAngle,
            phase,
            reliable: false,
            safetyNote: SAFETY_PAIN_NOTE,
          };
        }

        const torsoPitch = torsoPitchFromVerticalDeg(shoulder, hip);
        smoothedTorsoPitch = ema(smoothedTorsoPitch, torsoPitch);
        const kneeAngle = interiorAngle(hip, knee, ankle);
        if (kneeAngle !== null && (kneeAngle < 148 || ctx.repStage === "bottom")) {
          minPhaseAngle = minPhaseAngle === null ? kneeAngle : Math.min(minPhaseAngle, kneeAngle);
        } else if (kneeAngle !== null && kneeAngle > 162) {
          minPhaseAngle = null;
        }

        if (viewAngle === "front") {
          const lk = landmarks[25];
          const rk = landmarks[26];
          const lh = landmarks[23];
          const rh = landmarks[24];
          const la = landmarks[27];
          const ra = landmarks[28];
          if (usable(lk) && usable(rk) && usable(lh) && usable(rh) && usable(la) && usable(ra) && (kneeAngle ?? 180) < 142) {
            const hipSpan = Math.abs(lh.x - rh.x);
            const kneeSpan = Math.abs(lk.x - rk.x);
            const ankleSpan = Math.abs(la.x - ra.x);
            if (hipSpan > 0.03 && kneeSpan < hipSpan * 0.72 && kneeSpan < ankleSpan * 0.8) {
              candidate = {
                severity: "adjust",
                cueCode: "squat_knee_alignment",
                cue: "Keep knees tracking over toes",
                detail: "Gently press knees outward in line with your feet as you squat.",
                reliable: true,
              };
            }
          }
        } else if ((viewAngle === "side" || viewAngle === "oblique") && (kneeAngle ?? 180) < 145) {
          if ((smoothedTorsoPitch ?? 0) > 48) {
            candidate = {
              severity: "adjust",
              cueCode: "adjust_torso",
              cue: "Adjust your torso position",
              detail: "Keep your chest open and avoid leaning too far forward.",
              reliable: true,
            };
          } else if (smoothedAngularSpeed > FAST_SPEED_DEG_PER_SEC) {
            candidate = {
              severity: "adjust",
              cueCode: "controlled_tempo",
              cue: "Maintain a controlled movement",
              detail: "Slow the descent and rise steadily through your feet.",
              reliable: true,
            };
          } else if (phase === "concentric" && minPhaseAngle !== null && minPhaseAngle > 125) {
            candidate = {
              severity: "adjust",
              cueCode: "squat_depth_partial",
              cue: "Bend knees smoothly as mobility allows",
              detail: "Stay within a pain-free depth rather than forcing low range.",
              reliable: true,
            };
          }
        } else if (viewAngle === "unknown") {
          return {
            severity: "insufficient",
            cueCode: "angle_unclear",
            cue: "Try a side-view camera position",
            detail: "A 45° or side angle works best for squat depth and torso posture.",
            viewAngle,
            phase,
            reliable: false,
            safetyNote: SAFETY_PAIN_NOTE,
          };
        }
      } else if (kind === "lunge") {
        if (!usable(shoulder) || !usable(hip) || !usable(knee) || !usable(ankle)) {
          return {
            severity: "insufficient",
            cueCode: "lunge_full_body",
            cue: "Move fully into the camera frame",
            detail: "Keep upper body, hips, and ankles inside the frame.",
            viewAngle,
            phase,
            reliable: false,
            safetyNote: SAFETY_PAIN_NOTE,
          };
        }

        const torsoPitch = torsoPitchFromVerticalDeg(shoulder, hip);
        smoothedTorsoPitch = ema(smoothedTorsoPitch, torsoPitch);
        const lKneeAngle =
          usable(landmarks[23]) && usable(landmarks[25]) && usable(landmarks[27])
            ? interiorAngle(landmarks[23], landmarks[25], landmarks[27])
            : null;
        const rKneeAngle =
          usable(landmarks[24]) && usable(landmarks[26]) && usable(landmarks[28])
            ? interiorAngle(landmarks[24], landmarks[26], landmarks[28])
            : null;
        const activeKneeAngle = lKneeAngle !== null && rKneeAngle !== null ? Math.min(lKneeAngle, rKneeAngle) : lKneeAngle ?? rKneeAngle;

        if ((activeKneeAngle ?? 180) < 146 && (smoothedTorsoPitch ?? 0) > 36) {
          candidate = {
            severity: "adjust",
            cueCode: "adjust_torso",
            cue: "Adjust your torso position",
            detail: "Keep your torso upright while stepping back into the lunge.",
            reliable: true,
          };
        } else if (viewAngle === "front" && (activeKneeAngle ?? 180) < 142 && Math.abs(knee.x - ankle.x) > torso * 0.28) {
          candidate = {
            severity: "adjust",
            cueCode: "lunge_knee_track",
            cue: "Keep your front knee aligned",
            detail: "Track your front knee over your midfoot instead of drifting inward.",
            reliable: true,
          };
        } else if (smoothedAngularSpeed > FAST_SPEED_DEG_PER_SEC) {
          candidate = {
            severity: "adjust",
            cueCode: "controlled_tempo",
            cue: "Maintain a controlled movement",
            detail: "Step back and rise smoothly without bouncing at the bottom.",
            reliable: true,
          };
        }
      } else if (kind === "row") {
        if (!usable(shoulder) || !usable(elbow) || !usable(hip)) {
          return {
            severity: "insufficient",
            cueCode: "row_joints",
            cue: "Move fully into the camera frame",
            detail: "Keep shoulders, elbows, and hips clearly inside the frame.",
            viewAngle,
            phase,
            reliable: false,
            safetyNote: equipmentSafetyNote ?? SAFETY_PAIN_NOTE,
          };
        }

        const torsoPitch = torsoPitchFromVerticalDeg(shoulder, hip);
        smoothedTorsoPitch = ema(smoothedTorsoPitch, torsoPitch);
        rowTorsoSamples.push(smoothedTorsoPitch);
        if (rowTorsoSamples.length > 14) rowTorsoSamples.shift();
        const torsoSwing =
          rowTorsoSamples.length >= 6 ? Math.max(...rowTorsoSamples) - Math.min(...rowTorsoSamples) : 0;

        if (torsoSwing > 18) {
          candidate = {
            severity: "adjust",
            cueCode: "adjust_torso",
            cue: "Adjust your torso position",
            detail: "Keep your torso steady instead of swinging backward on each pull.",
            reliable: true,
          };
        } else if (smoothedAngularSpeed > FAST_SPEED_DEG_PER_SEC) {
          candidate = {
            severity: "adjust",
            cueCode: "controlled_tempo",
            cue: "Maintain a controlled movement",
            detail: "Pull steadily with your upper back and lower with control.",
            reliable: true,
          };
        }
      }

      const settled = stabilizeCandidate(candidate, timestampMs);
      return {
        ...settled,
        viewAngle,
        phase,
        safetyNote: equipmentSafetyNote ?? SAFETY_PAIN_NOTE,
      };
    },
  };
}

export function createFormSessionAccumulator(): FormSessionAccumulator {
  return {
    evaluatedFrames: 0,
    reliableFrames: 0,
    cueCounts: {},
  };
}

export function recordFormObservation(acc: FormSessionAccumulator, obs: FormObservation): void {
  acc.evaluatedFrames += 1;
  if (!obs.reliable) return;
  acc.reliableFrames += 1;
  const existing = acc.cueCounts[obs.cueCode];
  if (existing) {
    existing.count += 1;
  } else {
    acc.cueCounts[obs.cueCode] = {
      cue: obs.cue,
      severity: obs.severity,
      count: 1,
    };
  }
}

/**
 * Summarizes real observed tracking coverage and cues from the session without inventing
 * accuracy percentages, scores, calories, or medical judgements.
 */
export function buildSessionTechniqueSummary(
  acc: FormSessionAccumulator,
  detectedReps: number,
  confirmedReps: number | null,
): SessionTechniqueSummary {
  if (acc.reliableFrames < MIN_RELIABLE_SUMMARY_FRAMES || acc.evaluatedFrames === 0) {
    return {
      enoughData: false,
      detectedReps,
      confirmedReps,
      topCue: "Not enough tracking data.",
      trackingCoveragePct: null,
      coverageLabel: "Not enough tracking data.",
      focusAreas: [],
      safetyReminder: SAFETY_PAIN_NOTE,
    };
  }

  const coveragePct = Math.max(0, Math.min(100, Math.round((acc.reliableFrames / acc.evaluatedFrames) * 100)));
  const entries = Object.values(acc.cueCounts).sort((a, b) => b.count - a.count);
  const adjustEntries = entries.filter(item => item.severity === "adjust" && item.count >= 2);
  const dominantAdjust = adjustEntries[0];
  const topCue =
    dominantAdjust && dominantAdjust.count >= acc.reliableFrames * 0.2
      ? dominantAdjust.cue
      : entries[0]?.cue ?? "Good alignment";

  const focusAreas =
    adjustEntries.length > 0
      ? adjustEntries.slice(0, 2).map(item => item.cue)
      : ["Alignment stayed steady across tracked frames — keep moving at a controlled pace."];

  return {
    enoughData: true,
    detectedReps,
    confirmedReps,
    topCue,
    trackingCoveragePct: coveragePct,
    coverageLabel: `${coveragePct}% (${acc.reliableFrames}/${acc.evaluatedFrames} tracked frames)`,
    focusAreas,
    safetyReminder: SAFETY_PAIN_NOTE,
  };
}
