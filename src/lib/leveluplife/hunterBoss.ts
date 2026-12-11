import type { Session } from "./engine/builder";
import type { Move } from "./engine/patterns";
import { parseTarget } from "./engine/xp";
import { exerciseById } from "./exercises/library";
import { movementKindForExercise } from "./visionMotion";
import type { ActiveSessionState, AppState, FitnessLevel } from "./types";

export type BossId = "stone_golem" | "shadow_wolf" | "flame_oni" | "frost_serpent" | "abyssal_monarch";
export type BossBattleStatus = "idle" | "active" | "paused" | "completed" | "abandoned";
export type BossAnimationState = "idle" | "prep" | "lunge" | "attack" | "hit" | "stagger" | "defeat";
export type PlayerAttackEffectKind =
  | "slash"
  | "earth_impact"
  | "directional_strike"
  | "energy_pull"
  | "core_surge"
  | "focus_strike"
  | "shadow_claw"
  | "phantom_lunge"
  | "eclipse_surge";

export interface BossDefinition {
  id: BossId;
  name: string;
  tierLabel: string;
  subtitle: string;
  playable: boolean;
  accentHex: string;
  environmentLabel: string;
  description: string;
}

export const BOSS_CATALOG: readonly BossDefinition[] = [
  {
    id: "stone_golem",
    name: "Stone Golem",
    tierLabel: "Beginner",
    subtitle: "Ancient Ruin Guardian",
    playable: true,
    accentHex: "#F5A623",
    environmentLabel: "Mountain cliffs & ancient waterfall ruins",
    description: "Massive moss-clad stone colossus powered by a glowing golden chest core. Defeat it with one personalized full-body workout.",
  },
  {
    id: "shadow_wolf",
    name: "Shadow Wolf",
    tierLabel: "Easy",
    subtitle: "Nightfall Stalker",
    playable: true,
    accentHex: "#9333EA",
    environmentLabel: "Moonlit shadow ridge",
    description: "Fast shadow beast with glowing purple eyes and trailing shadow energy. Defeat it with an agility, coordination, and endurance workout.",
  },
  {
    id: "flame_oni",
    name: "Flame Oni",
    tierLabel: "Medium",
    subtitle: "Ember Cleaver",
    playable: false,
    accentHex: "#EA580C",
    environmentLabel: "Burning battlefield",
    description: "Towering red demon wielding a spiked iron club. Planned for the next Boss Battle release.",
  },
  {
    id: "frost_serpent",
    name: "Frost Serpent",
    tierLabel: "Hard",
    subtitle: "Glacial Leviathan",
    playable: false,
    accentHex: "#0EA5E9",
    environmentLabel: "Frozen crystal cavern",
    description: "Crystalline ice serpent with jagged frost spines. Planned for the next Boss Battle release.",
  },
  {
    id: "abyssal_monarch",
    name: "Abyssal Monarch",
    tierLabel: "Final Boss",
    subtitle: "Eclipse Sovereign",
    playable: false,
    accentHex: "#7E22CE",
    environmentLabel: "Purple eclipse citadel",
    description: "Armored dark sovereign beneath the purple eclipse. Planned final boss encounter.",
  },
] as const;

export function bossById(id: string | undefined): BossDefinition | undefined {
  return BOSS_CATALOG.find(item => item.id === id);
}

export interface BossBattleRecord {
  battleId: string;
  bossId: BossId;
  status: BossBattleStatus;
  experience: FitnessLevel;
  maxHp: number;
  currentHp: number;
  appliedEvents: string[];
  completedSets: number;
  totalSets: number;
  startedAt: number;
  updatedAt: number;
  completedAt?: number;
}

export interface HunterBossProgress {
  battles: Partial<Record<BossId, BossBattleRecord>>;
  defeatedCounts: Partial<Record<BossId, number>>;
  /** Reserved policy marker so prototype battles remain bonus-reward free unless approved. */
  rewardPolicy: "prototype-no-bonus";
}

export interface HunterBossBinding {
  bossId: BossId;
  battleId: string;
}

export interface HunterBossSessionState extends ActiveSessionState {
  bossBattle: HunterBossBinding;
  experience: FitnessLevel;
}

export interface CombatEffectSpec {
  kind: PlayerAttackEffectKind;
  label: string;
  summary: string;
  heavy: boolean;
}

export function combatEffectForExercise(exerciseId: string, pattern?: string, bossId?: BossId): CombatEffectSpec {
  const kind = movementKindForExercise(exerciseId, pattern);
  if (bossId === "shadow_wolf") {
    if (kind === "lunge") {
      return { kind: "phantom_lunge", label: "Phantom Lunge", summary: "Controlled agility lunge slices through shadow aura", heavy: false };
    }
    if (kind === "squat") {
      return { kind: "shadow_claw", label: "Split Fang Strike", summary: "Single-leg balance strike counters wolf speed", heavy: true };
    }
    if (kind === "push") {
      return { kind: "shadow_claw", label: "Violet Slash", summary: "Controlled push-up tempo breaks wolf guard", heavy: false };
    }
    if (exerciseId === "cardio-walk") {
      return { kind: "eclipse_surge", label: "Nightfall Endurance", summary: "Sustained aerobic pace exhausts shadow energy", heavy: true };
    }
    return { kind: "eclipse_surge", label: "Umbral Counter", summary: "Controlled coordination strike lands cleanly", heavy: false };
  }
  if (kind === "push") {
    return { kind: "slash", label: "Kinetic Slash", summary: "Fast light strike from clean push-ups", heavy: false };
  }
  if (kind === "squat") {
    return { kind: "earth_impact", label: "Earth Impact", summary: "Heavy ground shockwave from squats", heavy: true };
  }
  if (kind === "lunge") {
    return { kind: "directional_strike", label: "Vector Strike", summary: "Directional energy lunge strike", heavy: false };
  }
  if (kind === "row") {
    return { kind: "energy_pull", label: "Iron Surge", summary: "Upper-back pull strike against stone armor", heavy: true };
  }
  if (kind === "plank") {
    return { kind: "core_surge", label: "Core Resonance", summary: "Sustained plank brace breaks guard", heavy: true };
  }
  return { kind: "focus_strike", label: "Focus Strike", summary: "Controlled effort chips boss guard", heavy: false };
}

function makeMove(id: string, reps: string, rest: number, fallbackName: string, fallbackPattern: Move["pattern"], fallbackCue: string): Move {
  const ex = exerciseById(id);
  return {
    id,
    name: ex?.name ?? fallbackName,
    pattern: ex?.pattern ?? fallbackPattern,
    level: ex?.difficulty ?? "beginner",
    equipment: ex?.equipment ?? "none",
    apartmentSafe: ex?.apartmentSafe ?? true,
    reps,
    rest,
    cue: ex?.cue ?? fallbackCue,
    scienceNote: ex?.scienceNote,
  };
}

function experienceScaleSets(level: FitnessLevel): {
  push: { id: string; reps: string };
  squat: { id: string; reps: string };
  row: { id: string; reps: string };
  lunge: { id: string; reps: string };
  plank: { id: string; reps: string };
  rest: number;
} {
  if (level === "advanced") {
    return {
      push: { id: "push-bw", reps: "3 × 16" },
      squat: { id: "squat-bw", reps: "3 × 20" },
      row: { id: "pull-towel-row", reps: "3 × 14" },
      lunge: { id: "lunge-bw", reps: "3 × 10 / leg" },
      plank: { id: "core-plank", reps: "2 × 50 sec" },
      rest: 60,
    };
  }
  if (level === "intermediate") {
    return {
      push: { id: "push-bw", reps: "3 × 12" },
      squat: { id: "squat-bw", reps: "3 × 16" },
      row: { id: "pull-towel-row", reps: "3 × 10" },
      lunge: { id: "lunge-bw", reps: "2 × 8 / leg" },
      plank: { id: "core-plank", reps: "2 × 35 sec" },
      rest: 60,
    };
  }
  return {
    push: { id: "push-incline", reps: "3 × 8" },
    squat: { id: "squat-bw", reps: "3 × 10" },
    row: { id: "pull-towel-row", reps: "2 × 8" },
    lunge: { id: "lunge-bw", reps: "2 × 6 / leg" },
    plank: { id: "core-plank", reps: "2 × 20 sec" },
    rest: 60,
  };
}

function resolveEquipmentRow(equipment: string[] | undefined, fallbackId: string, reps: string, rest: number): Move {
  const eq = new Set(equipment ?? []);
  if (eq.has("dumbbells")) {
    return makeMove("pull-db-row", reps, rest, "One-Arm Dumbbell Row", "pull", "Row elbow cleanly toward hip.");
  }
  if (eq.has("bands")) {
    return makeMove("pull-band-row", reps, rest, "Band Row", "pull", "Pull elbows back squeezing shoulder blades.");
  }
  return makeMove(fallbackId, reps, rest, "Towel Row (Door)", "pull", "Pull chest smoothly toward anchor.");
}

function stepCountForMove(move: Move): number {
  const parsed = parseTarget(move.reps);
  return parsed.kind === "reps" ? Math.max(1, parsed.sets) : Math.max(1, parsed.sets ?? 1);
}

function shadowWolfMoves(level: FitnessLevel): {
  warmup: Move[];
  main: Move[];
  cooldown: Move[];
  durationMin: number;
} {
  const lungeReps = level === "advanced" ? "3 × 10 / leg" : level === "intermediate" ? "2 × 8 / leg" : "2 × 6 / leg";
  const splitReps = level === "advanced" ? "3 × 12 / leg" : level === "intermediate" ? "3 × 10 / leg" : "2 × 8 / leg";
  const birdDogReps = level === "advanced" ? "3 × 12 / side" : level === "intermediate" ? "3 × 10 / side" : "2 × 8 / side";
  const pushId = level === "beginner" ? "push-incline" : "push-bw";
  const pushReps = level === "advanced" ? "3 × 16" : level === "intermediate" ? "3 × 12" : "3 × 8";
  const deadBugReps = level === "advanced" ? "3 × 12 / side" : level === "intermediate" ? "3 × 10 / side" : "2 × 8 / side";
  const walkReps = level === "advanced" ? "1 × 10 min" : level === "intermediate" ? "1 × 8 min" : "1 × 5 min";
  const rest = level === "advanced" ? 45 : 50;

  return {
    warmup: [
      makeMove("mob-hip", "1 × 30 sec", 15, "Hip Flexor Stretch", "mobility", "Open hips smoothly before lunging."),
    ],
    main: [
      makeMove("lunge-bw", lungeReps, rest, "Reverse Lunge", "squat", "Step back with smooth balance and control."),
      makeMove("squat-split", splitReps, rest, "Split Squat", "squat", "Lower vertically with steady knee tracking."),
      makeMove("core-birddog", birdDogReps, 35, "Bird Dog", "core", "Extend opposite arm and leg without twisting."),
      makeMove(pushId, pushReps, rest, "Push-Up", "push", "Move with crisp, controlled cadence."),
      makeMove("core-deadbug", deadBugReps, 35, "Dead Bug", "core", "Keep lower back quiet while extending."),
      makeMove("cardio-walk", walkReps, 30, "Brisk Walk", "cardio", "Maintain brisk, sustainable endurance pacing."),
    ],
    cooldown: [
      makeMove("rec-doorway-pec", "1 × 30 sec", 0, "Doorway Pec Stretch", "mobility", "Open chest and settle breathing."),
    ],
    durationMin: level === "advanced" ? 28 : level === "intermediate" ? 22 : 16,
  };
}

/**
 * Computes exact authoritative battle HP so completing the user's personalized prescription
 * always reduces HP from maxHp cleanly to 0 without requiring extra workouts.
 */
export function buildBossEncounterPlan(
  bossId: BossId,
  state: Pick<AppState, "profile" | "adaptiveBoost">,
): {
  session: Session;
  experience: FitnessLevel;
  maxHp: number;
  totalSets: number;
  damagePerEvent: Record<string, number>;
} {
  const boss = bossById(bossId) ?? BOSS_CATALOG[0];
  const baseLevel: FitnessLevel = state.profile?.level ?? "beginner";
  // Respect fatigue/recovery signal cleanly without spiking above user fitness level.
  const effectiveLevel: FitnessLevel =
    state.adaptiveBoost === -1 && baseLevel === "advanced"
      ? "intermediate"
      : state.adaptiveBoost === -1 && baseLevel === "intermediate"
        ? "beginner"
        : baseLevel;

  let warmup: Move[];
  let main: Move[];
  let cooldown: Move[];
  let durationMin: number;

  if (boss.id === "shadow_wolf") {
    const wolf = shadowWolfMoves(effectiveLevel);
    warmup = wolf.warmup;
    main = wolf.main;
    cooldown = wolf.cooldown;
    durationMin = wolf.durationMin;
  } else {
    const spec = experienceScaleSets(effectiveLevel);
    warmup = [
      makeMove("mob-catcow", "1 × 30 sec", 15, "Cat-Cow Mobility", "mobility", "Move spine smoothly with breathing."),
    ];
    main = [
      makeMove(spec.push.id, spec.push.reps, spec.rest, "Push-Up", "push", "Brace torso and press smoothly."),
      makeMove(spec.squat.id, spec.squat.reps, spec.rest, "Bodyweight Squat", "squat", "Sit hips back and drive tall."),
      resolveEquipmentRow(state.profile?.equipment, spec.row.id, spec.row.reps, spec.rest),
      makeMove(spec.lunge.id, spec.lunge.reps, spec.rest, "Reverse Lunge", "squat", "Control descent cleanly."),
      makeMove(spec.plank.id, spec.plank.reps, 30, "Plank", "core", "Keep shoulders, hips, and heels steady."),
    ];
    cooldown = [
      makeMove("rec-childs-pose", "1 × 30 sec", 0, "Child’s Pose", "mobility", "Recover breathing cleanly."),
    ];
    durationMin = effectiveLevel === "advanced" ? 26 : effectiveLevel === "intermediate" ? 20 : 14;
  }

  const allMoves = [...warmup, ...main, ...cooldown];
  const damagePerEvent: Record<string, number> = {};
  let totalHp = 0;
  let totalSets = 0;

  allMoves.forEach((move, cursor) => {
    const sets = stepCountForMove(move);
    totalSets += sets;
    const isMain = cursor >= warmup.length && cursor < warmup.length + main.length;
    const stepDmg = isMain ? 60 : 20;
    const finishBonus = isMain ? 40 : 10;
    for (let s = 1; s <= sets; s++) {
      const dmg = s === sets ? stepDmg + finishBonus : stepDmg;
      damagePerEvent[`set:${cursor}:${s}`] = dmg;
      totalHp += dmg;
    }
  });

  const session: Session = {
    id: `boss-${boss.id}-${effectiveLevel}`,
    protocolId: `boss-${boss.id}`,
    protocolName: `${boss.name} Trial`,
    reason: `Challenge ${boss.name} using your personalized ${effectiveLevel} targets.`,
    durationMin,
    intensity: effectiveLevel === "advanced" ? "high" : effectiveLevel === "intermediate" ? "moderate" : "low",
    warmup,
    main,
    cooldown,
  };

  return {
    session,
    experience: effectiveLevel,
    maxHp: totalHp,
    totalSets,
    damagePerEvent,
  };
}

export function damageForBossStep(
  bossId: BossId,
  experience: FitnessLevel,
  cursor: number,
  currentSet: number,
  totalMoves: number,
  currentMoveSets: number,
): number {
  const isWarmupOrCooldown = cursor === 0 || cursor === totalMoves - 1;
  const base = isWarmupOrCooldown ? 20 : 60;
  const finishBonus = currentSet >= currentMoveSets ? (isWarmupOrCooldown ? 10 : 40) : 0;
  void bossId;
  void experience;
  return base + finishBonus;
}

export function createInitialBossProgress(): HunterBossProgress {
  return {
    battles: {},
    defeatedCounts: {},
    rewardPolicy: "prototype-no-bonus",
  };
}

export function applyBossDamageEvent(
  record: BossBattleRecord,
  eventId: string,
  damage: number,
  now: number,
): BossBattleRecord {
  if (record.status !== "active" && record.status !== "paused") return record;
  if (!eventId || record.appliedEvents.includes(eventId)) return record;
  if (!Number.isFinite(damage) || damage <= 0) return record;

  const safeDamage = Math.round(damage);
  const nextHp = Math.max(0, record.currentHp - safeDamage);
  const defeated = nextHp === 0;
  return {
    ...record,
    currentHp: nextHp,
    status: defeated ? "completed" : "active",
    appliedEvents: [...record.appliedEvents, eventId],
    completedSets: Math.min(record.totalSets, record.completedSets + 1),
    updatedAt: now,
    completedAt: defeated ? now : undefined,
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const validBossIds = new Set<BossId>(["stone_golem", "shadow_wolf", "flame_oni", "frost_serpent", "abyssal_monarch"]);
const validStatuses = new Set<BossBattleStatus>(["idle", "active", "paused", "completed", "abandoned"]);
const validLevels = new Set<FitnessLevel>(["beginner", "intermediate", "advanced"]);

export function validBossRecord(value: unknown): value is BossBattleRecord {
  if (!isObj(value)) return false;
  if (
    typeof value.battleId !== "string" ||
    !value.battleId ||
    !validBossIds.has(value.bossId as BossId) ||
    !validStatuses.has(value.status as BossBattleStatus) ||
    !validLevels.has(value.experience as FitnessLevel) ||
    !Number.isSafeInteger(value.maxHp) ||
    (value.maxHp as number) <= 0 ||
    !Number.isSafeInteger(value.currentHp) ||
    (value.currentHp as number) < 0 ||
    (value.currentHp as number) > (value.maxHp as number) ||
    !Array.isArray(value.appliedEvents) ||
    !value.appliedEvents.every(e => typeof e === "string" && e.length > 0) ||
    new Set(value.appliedEvents).size !== value.appliedEvents.length ||
    !Number.isSafeInteger(value.completedSets) ||
    !Number.isSafeInteger(value.totalSets) ||
    (value.completedSets as number) < 0 ||
    (value.totalSets as number) <= 0 ||
    !Number.isSafeInteger(value.startedAt) ||
    !Number.isSafeInteger(value.updatedAt)
  ) {
    return false;
  }
  if (value.completedAt !== undefined && !Number.isSafeInteger(value.completedAt)) return false;
  return true;
}

export function validHunterBossProgress(value: unknown): value is HunterBossProgress {
  if (!isObj(value)) return false;
  if (value.rewardPolicy !== "prototype-no-bonus") return false;
  if (!isObj(value.battles) || !isObj(value.defeatedCounts)) return false;
  for (const [k, rec] of Object.entries(value.battles)) {
    if (!validBossIds.has(k as BossId)) return false;
    if (rec !== undefined && (!validBossRecord(rec) || rec.bossId !== k)) return false;
  }
  for (const [k, count] of Object.entries(value.defeatedCounts)) {
    if (!validBossIds.has(k as BossId)) return false;
    if (count !== undefined && (!Number.isSafeInteger(count) || (count as number) < 0)) return false;
  }
  return true;
}

export function validBossSessionBinding(value: unknown): value is HunterBossBinding {
  return isObj(value) && validBossIds.has(value.bossId as BossId) && typeof value.battleId === "string" && value.battleId.length > 0;
}
