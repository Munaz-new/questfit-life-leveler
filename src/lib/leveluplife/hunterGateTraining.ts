import { MOVES, ROUTINE_MOVES, type Equip, type Move } from "./engine/patterns";
import type { Session } from "./engine/builder";
import { parseTarget } from "./engine/xp";
import { exerciseById, EXERCISES } from "./exercises/library";
import type { Exercise, MuscleGroup } from "./exercises/types";
import {
  activeGateStageId,
  gateCalendarDay,
  nextGateObjective,
  STAGE_FINISH_GRACE,
  type GateCategory,
  type GateMovePrescription,
  type GateMoveRole,
  type GateObjective,
  type GateOffer,
  type GateStagePrescription,
  type HunterGate,
} from "./hunterGate";
import type { ProgressionWorkout } from "./progression";
import type { AppState, FitnessLevel } from "./types";
import { getWorkoutActivity, workoutDateKey } from "./workoutActivity";
import { hasLowTrainingReadiness, recentMuscleTraining, type WorkoutRecommendation } from "./workoutRecommendation";

export interface GateWorkoutRecommendation extends WorkoutRecommendation {
  experience: FitnessLevel;
  equipment: Equip[];
  customized: boolean;
  advisory?: string;
  prescription: GateStagePrescription;
}

type RepSpec = { sets: number; reps: number; perLeg?: boolean };
type TimeSpec = { sets: number; seconds: number; unit: "sec" | "min" };

const S_RANK_BASE: Record<FitnessLevel, {
  push: RepSpec;
  squat: RepSpec;
  row: RepSpec;
  lunge: RepSpec;
  plank: TimeSpec;
  cardio: TimeSpec;
}> = {
  beginner: {
    push: { sets: 3, reps: 8 },
    squat: { sets: 3, reps: 12 },
    row: { sets: 2, reps: 8 },
    lunge: { sets: 2, reps: 6, perLeg: true },
    plank: { sets: 2, seconds: 20, unit: "sec" },
    cardio: { sets: 1, seconds: 5 * 60, unit: "min" },
  },
  intermediate: {
    push: { sets: 3, reps: 15 },
    squat: { sets: 3, reps: 18 },
    row: { sets: 3, reps: 12 },
    lunge: { sets: 2, reps: 10, perLeg: true },
    plank: { sets: 2, seconds: 40, unit: "sec" },
    cardio: { sets: 1, seconds: 10 * 60, unit: "min" },
  },
  advanced: {
    push: { sets: 3, reps: 20 },
    squat: { sets: 3, reps: 25 },
    row: { sets: 3, reps: 15 },
    lunge: { sets: 3, reps: 12, perLeg: true },
    plank: { sets: 2, seconds: 60, unit: "sec" },
    cardio: { sets: 1, seconds: 15 * 60, unit: "min" },
  },
};

const LEGENDARY_BASE: Record<FitnessLevel, {
  push: RepSpec;
  squat: RepSpec;
  row: RepSpec;
  lunge: RepSpec;
  plank: TimeSpec;
  cardio: TimeSpec;
}> = {
  beginner: {
    push: { sets: 3, reps: 12 },
    squat: { sets: 3, reps: 15 },
    row: { sets: 2, reps: 10 },
    lunge: { sets: 2, reps: 8, perLeg: true },
    plank: { sets: 2, seconds: 30, unit: "sec" },
    cardio: { sets: 1, seconds: 10 * 60, unit: "min" },
  },
  intermediate: {
    push: { sets: 3, reps: 20 },
    squat: { sets: 3, reps: 25 },
    row: { sets: 3, reps: 15 },
    lunge: { sets: 2, reps: 12, perLeg: true },
    plank: { sets: 2, seconds: 60, unit: "sec" },
    cardio: { sets: 1, seconds: 20 * 60, unit: "min" },
  },
  advanced: {
    push: { sets: 3, reps: 25 },
    squat: { sets: 3, reps: 30 },
    row: { sets: 3, reps: 15 },
    lunge: { sets: 3, reps: 15, perLeg: true },
    plank: { sets: 3, seconds: 60, unit: "sec" },
    cardio: { sets: 1, seconds: 30 * 60, unit: "min" },
  },
};

const RECOVERY_PRESCRIPTION: Record<FitnessLevel, GateMovePrescription[]> = {
  beginner: [
    { id: "mob-catcow", reps: "1:00 min", rest: 15, role: "recovery" },
    { id: "mob-hip", reps: "45s/side", rest: 15, role: "recovery" },
    { id: "rec-doorway-pec", reps: "30s/side", rest: 15, role: "recovery" },
    { id: "rec-childs-pose", reps: "1:00 min", rest: 0, role: "recovery" },
  ],
  intermediate: [
    { id: "mob-catcow", reps: "1:30 min", rest: 15, role: "recovery" },
    { id: "mob-hip", reps: "1:00/side", rest: 15, role: "recovery" },
    { id: "rec-doorway-pec", reps: "30s/side", rest: 15, role: "recovery" },
    { id: "rec-childs-pose", reps: "1:30 min", rest: 0, role: "recovery" },
  ],
  advanced: [
    { id: "mob-catcow", reps: "1:30 min", rest: 15, role: "recovery" },
    { id: "mob-hip", reps: "1:00/side", rest: 15, role: "recovery" },
    { id: "rec-doorway-pec", reps: "45s/side", rest: 15, role: "recovery" },
    { id: "rec-childs-pose", reps: "2:00 min", rest: 0, role: "recovery" },
  ],
};

const ROLE_CANDIDATE_IDS: Record<GateMoveRole, string[]> = {
  push: ["push-wall", "push-incline", "push-bw", "push-decline"],
  squat: ["squat-bw", "squat-goblet", "squat-split", "squat-pistol"],
  row: ["pull-towel-row", "pull-band-row", "pull-db-row", "pull-scap", "pull-pullup"],
  lunge: ["lunge-bw", "squat-split", "gym-reverse-lunge", "gym-dumbbell-lateral-lunge"],
  plank: ["core-plank", "core-side", "core-deadbug", "core-birddog"],
  cardio: ["cardio-walk", "gym-outdoor-walk", "gym-outdoor-run", "gym-jumping-jack", "gym-high-knees", "gym-mountain-climber"],
  recovery: ["mob-catcow", "mob-hip", "rec-doorway-pec", "rec-childs-pose"],
};

const MOVE_BY_ID = new Map(ROUTINE_MOVES.map(move => [move.id, move]));

export function gateTrainingLevel(state: Pick<AppState, "profile">): FitnessLevel {
  return state.profile?.level ?? "beginner";
}

function formatRepTarget(sets: number, reps: number, suffix = "") {
  return `${sets} × ${reps}${suffix}`;
}

function formatTimeTarget(spec: TimeSpec) {
  if (spec.unit === "min") {
    const mins = Math.max(1, Math.round(spec.seconds / 60));
    return spec.sets > 1 ? `${spec.sets} × ${mins} min` : `${mins} min`;
  }
  return spec.sets > 1 ? `${spec.sets} × ${spec.seconds}s` : `${spec.seconds}s`;
}

function hasHighRecentStrain(state: AppState, exerciseIds: string[]) {
  const idSet = new Set(exerciseIds);
  for (const row of state.workoutHistory.slice(0, 3)) {
    if (row.partial) continue;
    const matching = (row.loggedSets ?? []).filter(set => idSet.has(set.exerciseId) && set.kind !== "Warm-up");
    if (matching.some(set => (set.rpe ?? 0) >= 8.5)) return true;
  }
  return false;
}

function demonstratedModeratePushup(state: AppState) {
  return state.workoutHistory.some(row =>
    !row.partial && (row.loggedSets ?? []).some(set =>
      set.exerciseId === "push-bw" && set.kind !== "Warm-up" && (set.reps ?? 0) >= 6 && (set.rpe ?? 6) <= 7));
}

function pickRoleExercise(role: GateMoveRole, level: FitnessLevel, state: AppState, reduce: boolean): { id: string; note?: string } {
  const equip = new Set<Equip>(state.profile?.equipment?.length ? state.profile.equipment : ["none"]);
  if (role === "push") {
    if (level === "beginner") {
      if (reduce) return { id: equip.has("chair") ? "push-incline" : "push-wall" };
      if (demonstratedModeratePushup(state)) return { id: "push-bw" };
      return { id: equip.has("chair") ? "push-incline" : "push-wall" };
    }
    if (reduce && hasHighRecentStrain(state, ["push-bw", "push-decline"])) {
      return { id: equip.has("chair") ? "push-incline" : "push-wall", note: "Switched to a joint-friendly push-up variation after high recent effort." };
    }
    return { id: "push-bw" };
  }
  if (role === "squat") {
    if (level !== "beginner" && equip.has("dumbbells") && !reduce) {
      return { id: "squat-goblet", note: "Goblet Squat chosen for your dumbbells with controlled rep volume." };
    }
    return { id: "squat-bw" };
  }
  if (role === "row") {
    if (equip.has("dumbbells")) return { id: "pull-db-row" };
    if (equip.has("bands")) return { id: "pull-band-row" };
    return { id: "pull-towel-row" };
  }
  if (role === "lunge") return { id: "lunge-bw" };
  if (role === "plank") return { id: "core-plank" };
  return { id: "cardio-walk" };
}

function defaultRest(role: GateMoveRole, level: FitnessLevel) {
  if (role === "cardio" || role === "recovery") return 0;
  if (role === "plank") return 30;
  return level === "beginner" ? 45 : level === "intermediate" ? 60 : 75;
}

function estimateSessionMinutes(session: Session) {
  const seconds = [...session.warmup, ...session.main, ...session.cooldown].reduce((sum, move) => {
    const target = parseTarget(move.reps);
    const sets = target.kind === "reps" ? target.sets : target.sets ?? 1;
    const work = target.kind === "time"
      ? target.seconds * sets
      : Math.min(90, Math.max(24, (parseInt(target.perSet, 10) || 10) * 3)) * sets;
    return sum + work + Math.max(0, sets - 1) * move.rest + 15;
  }, 0);
  return Math.max(1, Math.ceil(seconds / 60));
}

function buildPrescriptionMoves(
  category: GateCategory,
  kind: "adaptive" | "strength" | "endurance" | "recovery",
  level: FitnessLevel,
  state: AppState,
  reduce: boolean,
): { moves: GateMovePrescription[]; notes: string[] } {
  if (kind === "recovery") {
    const moves = RECOVERY_PRESCRIPTION[level].map(item => ({ ...item }));
    return {
      moves,
      notes: reduce ? ["Gentle mobility and down-regulation pace calibrated for recovery."] : [],
    };
  }

  const base = category === "s" ? S_RANK_BASE[level] : LEGENDARY_BASE[level];
  const scale = reduce ? 0.75 : 1;
  const notes: string[] = [];

  if (kind === "endurance") {
    const { id } = pickRoleExercise("cardio", level, state, reduce);
    const minutes = Math.max(level === "beginner" ? 5 : 8, Math.round((base.cardio.seconds / 60) * scale));
    if (reduce) notes.push("Endurance duration gently scaled down for today's readiness.");
    return {
      moves: [{ id, reps: `${minutes} min`, rest: 0, role: "cardio" }],
      notes,
    };
  }

  const roles: ("push" | "squat" | "row" | "lunge" | "plank" | "cardio")[] = kind === "strength"
    ? ["push", "squat", "row", "lunge", "plank"]
    : ["push", "squat", "row", "lunge", "plank", "cardio"];

  const moves: GateMovePrescription[] = roles.map(role => {
    const picked = pickRoleExercise(role, level, state, reduce);
    if (picked.note) notes.push(picked.note);
    const rest = defaultRest(role, level);

    if (role === "cardio") {
      const minutes = Math.max(3, Math.round((base.cardio.seconds / 60) * scale));
      return { id: picked.id, reps: `${minutes} min`, rest, role };
    }
    if (role === "plank") {
      const seconds = Math.max(15, Math.round((base.plank.seconds * scale) / 5) * 5);
      const sets = reduce && base.plank.sets > 2 ? base.plank.sets - 1 : base.plank.sets;
      return { id: picked.id, reps: formatTimeTarget({ sets, seconds, unit: "sec" }), rest, role };
    }

    const spec = base[role];
    let sets = spec.sets;
    let reps = spec.reps;
    if (picked.id === "squat-goblet") {
      reps = level === "intermediate" ? 12 : 15;
    }
    if (reduce) {
      reps = Math.max(role === "lunge" ? 4 : 5, Math.round(reps * 0.75));
      if (sets > 2 && role === "lunge") sets = 2;
    }
    const suffix = role === "lunge" ? "/leg" : picked.id === "pull-db-row" ? "/side" : "";
    return { id: picked.id, reps: formatRepTarget(sets, reps, suffix), rest, role };
  });

  if (reduce) notes.unshift("Volume gently reduced by ~25% based on your recorded readiness or recent strain.");
  return { moves, notes };
}

export function buildGateStagePrescription(
  state: AppState,
  offer: GateOffer,
  now: number,
): GateStagePrescription {
  const objective = nextGateObjective(offer) ?? { kind: "adaptive" as const };
  const level = gateTrainingLevel(state);
  const day = workoutDateKey(new Date(now));
  const lowReadiness = hasLowTrainingReadiness(state, day);
  const recentStrain = hasHighRecentStrain(state, ["push-bw", "squat-bw", "lunge-bw", "pull-towel-row", "pull-db-row"]);
  const reduce = lowReadiness || state.adaptiveBoost === -1 || recentStrain;

  const { moves, notes } = buildPrescriptionMoves(offer.category, objective.kind, level, state, reduce);
  const rankLabel = offer.category === "legendary" ? "Legendary" : "S-Rank";
  const levelLabel = level[0].toUpperCase() + level.slice(1);
  const baseNote = `${rankLabel} ${levelLabel} prescription tailored to your equipment and experience.`;
  return {
    stageId: activeGateStageId(offer),
    experience: level,
    moves,
    customized: false,
    note: notes.length ? `${baseNote} ${notes.join(" ")}` : baseNote,
  };
}

function toMove(item: GateMovePrescription): Move | null {
  const base = MOVE_BY_ID.get(item.id);
  if (!base) return null;
  return { ...base, reps: item.reps, rest: item.rest };
}

function requiredEquipmentForMoves(moves: Move[]): Equip[] {
  const equipment = [...new Set(moves.map(move => move.equipment).filter(eq => eq !== "none"))];
  return equipment.length ? equipment : ["none"];
}

export function gateSubstitutionOptions(role: GateMoveRole, profileEquipment: Equip[]): Exercise[] {
  const equip = new Set<Equip>(profileEquipment.length ? profileEquipment : ["none"]);
  const candidateIds = ROLE_CANDIDATE_IDS[role];
  const explicit = candidateIds.flatMap(id => {
    const ex = exerciseById(id);
    return ex ? [ex] : [];
  });
  // Put exercises matching user's equipment or bodyweight first, then any remaining options.
  const matching = explicit.filter(ex => ex.equipment === "none" || equip.has(ex.equipment));
  const extra = explicit.filter(ex => ex.equipment !== "none" && !equip.has(ex.equipment));
  const seen = new Set(explicit.map(ex => ex.id));
  const patternTarget = role === "row" ? "pull" : role === "plank" ? "core" : role === "cardio" ? "cardio" : role === "recovery" ? "mobility" : role === "lunge" || role === "squat" ? "squat" : "push";
  const catalogExtra = EXERCISES.filter(ex =>
    !seen.has(ex.id) && ex.pattern === patternTarget && (ex.equipment === "none" || equip.has(ex.equipment)))
    .slice(0, 6);
  return [...matching, ...catalogExtra, ...extra];
}

export function gateMoveBounds(role: GateMoveRole, category: GateCategory, level: FitnessLevel) {
  if (role === "cardio") {
    const baseMin = Math.round((category === "s" ? S_RANK_BASE : LEGENDARY_BASE)[level].cardio.seconds / 60);
    return { kind: "minutes" as const, minMinutes: category === "s" ? 3 : 5, maxMinutes: Math.max(45, baseMin + 15) };
  }
  if (role === "plank") {
    const spec = (category === "s" ? S_RANK_BASE : LEGENDARY_BASE)[level].plank;
    return { kind: "seconds" as const, minSets: 1, maxSets: Math.max(4, spec.sets + 1), minSeconds: 10, maxSeconds: 120 };
  }
  if (role === "recovery") {
    return { kind: "seconds" as const, minSets: 1, maxSets: 2, minSeconds: 20, maxSeconds: 180 };
  }
  const spec = (category === "s" ? S_RANK_BASE : LEGENDARY_BASE)[level][role];
  return {
    kind: "reps" as const,
    minSets: 1,
    maxSets: Math.max(5, spec.sets + 1),
    minReps: Math.max(3, Math.ceil(spec.reps * 0.5)),
    maxReps: Math.max(35, spec.reps + 10),
  };
}

export function sanitizeGatePrescription(
  offer: GateOffer,
  state: AppState,
  editedMoves: GateMovePrescription[],
): GateStagePrescription | null {
  const objective = nextGateObjective(offer);
  if (!objective) return null;
  const level = gateTrainingLevel(state);
  const baseline = buildPrescriptionMoves(offer.category, objective.kind, level, state, false).moves;
  if (editedMoves.length !== baseline.length) return null;

  const sanitized: GateMovePrescription[] = [];
  for (let i = 0; i < baseline.length; i++) {
    const baseMove = baseline[i];
    const edited = editedMoves[i];
    if (!edited || edited.role !== baseMove.role) return null;
    const allowedIds = new Set(gateSubstitutionOptions(baseMove.role, state.profile?.equipment ?? ["none"]).map(ex => ex.id));
    if (!allowedIds.has(edited.id) || !exerciseById(edited.id)) return null;

    const rest = Math.max(0, Math.min(300, Math.round(Number.isFinite(edited.rest) ? edited.rest : baseMove.rest)));
    const parsed = parseTarget(edited.reps);
    const bounds = gateMoveBounds(baseMove.role, offer.category, level);
    let reps = baseMove.reps;

    if (bounds.kind === "minutes") {
      const mins = parsed.kind === "time" ? Math.round(parsed.seconds / 60) : parseInt(edited.reps, 10);
      const clamped = Math.max(bounds.minMinutes, Math.min(bounds.maxMinutes, Number.isFinite(mins) ? mins : bounds.minMinutes));
      reps = `${clamped} min`;
    } else if (bounds.kind === "seconds") {
      const sets = parsed.kind === "time" ? (parsed.sets ?? 1) : 1;
      const secs = parsed.kind === "time" ? parsed.seconds : parseInt(edited.reps, 10) || bounds.minSeconds;
      const clampedSets = Math.max(bounds.minSets, Math.min(bounds.maxSets, sets));
      const clampedSecs = Math.max(bounds.minSeconds, Math.min(bounds.maxSeconds, secs));
      if (baseMove.role === "recovery") {
        const perSide = /\/side/i.test(edited.reps) || /\/side/i.test(baseMove.reps);
        reps = perSide ? `${clampedSecs}s/side` : `${clampedSecs}s`;
      } else {
        reps = `${clampedSets} × ${clampedSecs}s`;
      }
    } else {
      const sets = parsed.kind === "reps" ? parsed.sets : 1;
      const perSetNum = parsed.kind === "reps" ? parseInt(parsed.perSet, 10) : parseInt(edited.reps, 10);
      const clampedSets = Math.max(bounds.minSets, Math.min(bounds.maxSets, sets));
      const clampedReps = Math.max(bounds.minReps, Math.min(bounds.maxReps, Number.isFinite(perSetNum) ? perSetNum : bounds.minReps));
      const suffix = baseMove.role === "lunge" ? "/leg" : edited.id === "pull-db-row" ? "/side" : "";
      reps = `${clampedSets} × ${clampedReps}${suffix}`;
    }

    sanitized.push({ id: edited.id, reps, rest, role: baseMove.role });
  }

  return {
    stageId: activeGateStageId(offer),
    experience: level,
    moves: sanitized,
    customized: true,
    note: `Customized ${level[0].toUpperCase() + level.slice(1)} prescription saved for this quest stage.`,
  };
}

function resolveValidStagePrescription(state: AppState, offer: GateOffer, now: number): {
  stageKey: GateStagePrescription["stageId"];
  prescription: GateStagePrescription;
} {
  const stageKey = activeGateStageId(offer);
  const savedPrescription = offer.prescriptions?.[stageKey];
  const currentLevel = gateTrainingLevel(state);
  const validSaved =
    savedPrescription &&
    savedPrescription.moves.every(m => Boolean(exerciseById(m.id))) &&
    (savedPrescription.customized || savedPrescription.experience === currentLevel);
  const prescription = validSaved ? savedPrescription : buildGateStagePrescription(state, offer, now);
  return { stageKey, prescription };
}

function buildStageSessionParts(
  offer: GateOffer,
  prescription: GateStagePrescription,
  objectiveKind: GateObjective,
  stageKey: GateStagePrescription["stageId"],
  stageLabel: string,
  reason: string,
): {
  session: Session;
  allMovesCount: number;
  muscles: MuscleGroup[];
  equipment: Equip[];
} | null {
  const mainMoves = prescription.moves.map(toMove).filter((m): m is Move => Boolean(m));
  if (!mainMoves.length) return null;

  const includeWarmupCooldown = objectiveKind === "adaptive" || objectiveKind === "strength";
  const warmupIds = includeWarmupCooldown ? ["mob-catcow", "mob-hip"] : objectiveKind === "endurance" ? ["mob-hip"] : [];
  const cooldownIds = includeWarmupCooldown ? ["rec-doorway-pec", "rec-childs-pose"] : objectiveKind === "endurance" ? ["rec-childs-pose"] : [];
  const warmup = warmupIds.map(id => MOVES.find(m => m.id === id)).filter((m): m is Move => Boolean(m));
  const cooldown = cooldownIds.map(id => MOVES.find(m => m.id === id)).filter((m): m is Move => Boolean(m));
  const intensity: Session["intensity"] = objectiveKind === "recovery" ? "low"
    : prescription.experience === "advanced" ? "high" : "moderate";

  const session: Session = {
    id: `gate-${offer.id}-${stageKey}`,
    protocolId: `gate_${offer.category}_${objectiveKind}`,
    protocolName: stageLabel,
    reason,
    durationMin: 0,
    intensity,
    warmup,
    main: mainMoves,
    cooldown,
  };
  session.durationMin = estimateSessionMinutes(session);

  return {
    session,
    allMovesCount: warmup.length + mainMoves.length + cooldown.length,
    muscles: [...new Set(mainMoves.flatMap(move => exerciseById(move.id)?.primaryMuscles ?? []))].slice(0, 6) as MuscleGroup[],
    equipment: requiredEquipmentForMoves(mainMoves),
  };
}

/**
 * Estimates duration, move count, and experience for the next stage of an offer,
 * safe to call both before acceptance (Offer sheet / Home card) and after acceptance.
 */
export function estimateGateOfferSummary(
  state: AppState,
  offer: GateOffer,
  now: number,
): { durationMin: number; exerciseCount: number; experience: FitnessLevel; stageName: string } | null {
  const objective = nextGateObjective(offer);
  if (!objective) return null;
  const { stageKey, prescription } = resolveValidStagePrescription(state, offer, now);
  const stageLabel = offer.category === "legendary" ? `${offer.name} · ${objective.name}` : offer.name;
  const reason = prescription.note ?? `${offer.category === "legendary" ? "Legendary" : "S-Rank"} ${prescription.experience} stage workout.`;
  const built = buildStageSessionParts(offer, prescription, objective.kind, stageKey, stageLabel, reason);
  if (!built) return null;
  return {
    durationMin: built.session.durationMin,
    exerciseCount: built.allMovesCount,
    experience: prescription.experience,
    stageName: objective.name,
  };
}

export function planGateStage(
  state: AppState,
  gate: HunterGate,
  offer: GateOffer,
  now: number,
  studio: ProgressionWorkout[],
): { workout: GateWorkoutRecommendation } | { unavailable: string } {
  const objective = nextGateObjective(offer);
  const liveSession = state.hunterSession?.hunterGate.offerId === offer.id
    ? state.hunterSession
    : state.activeSession?.hunterGate?.offerId === offer.id
      ? state.activeSession
      : undefined;
  const inGraceSession = Boolean(
    liveSession &&
    liveSession.startedAt < offer.expiresAt &&
    now < offer.expiresAt + STAGE_FINISH_GRACE,
  );
  if (!state.profile || offer.status !== "accepted" || !objective || now < (offer.acceptedAt ?? offer.opensAt) ||
      (now >= offer.expiresAt && !inGraceSession)) {
    return { unavailable: "This quest is closed." };
  }

  if (objective.kind === "endurance" && offer.stages[0] &&
      gateCalendarDay(gate, offer.stages[0].completedAt) >= gateCalendarDay(gate, now)) {
    return { unavailable: "Trial of Endurance opens on a later calendar day after Trial of Strength." };
  }

  const day = workoutDateKey(new Date(now));
  const activity = getWorkoutActivity(state, day);
  const restDay = activity.days.some(item => item.isToday && item.schedule === "rest");
  const trained = state.workoutHistory.some(row => row.date === day && row.completedMoves > 0) ||
    studio.some(row => row.date === day);
  const recent = recentMuscleTraining(state, studio.filter(row => Array.isArray(row.exercises)), day);
  const trainedTodayMuscles = recent.filter(item => item.primary && item.daysAgo === 0 && item.loggedSets >= 4);

  const { stageKey, prescription } = resolveValidStagePrescription(state, offer, now);
  const stageLabel = offer.category === "legendary" ? `${offer.name} · ${objective.name}` : offer.name;
  const reason = prescription.note ?? `${offer.category === "legendary" ? "Legendary" : "S-Rank"} ${prescription.experience} stage workout.`;
  const built = buildStageSessionParts(offer, prescription, objective.kind, stageKey, stageLabel, reason);
  if (!built) return { unavailable: "No valid exercises were found for this stage." };

  const advisories: string[] = [];
  if (objective.kind !== "recovery" && restDay) {
    advisories.push("Today is a scheduled rest day — your rest schedule stays preserved. Customize for lighter work or save for tomorrow if needed.");
  } else if (objective.kind !== "recovery" && trained) {
    advisories.push("Training is already recorded today — pace yourself or use Customize workout for a safe reduction.");
  } else if (objective.kind !== "recovery" && trainedTodayMuscles.length > 0) {
    advisories.push("Earlier sets recorded today for some target muscles — adjust effort if fatigued.");
  }

  return {
    workout: {
      id: built.session.protocolId,
      name: stageLabel,
      reason,
      session: built.session,
      durationMin: built.session.durationMin,
      exerciseCount: built.allMovesCount,
      muscles: built.muscles,
      experience: prescription.experience,
      equipment: built.equipment,
      customized: Boolean(prescription.customized),
      advisory: advisories[0],
      prescription,
    },
  };
}
