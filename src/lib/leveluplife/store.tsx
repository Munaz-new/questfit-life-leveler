import { toggleHunterTitle, type HunterTitles } from "./hunterTitles";
import { openInventoryChest, purchaseStoreItem, toggleInventoryItem, type HunterInventory } from "./hunterInventory";
import { creditClearedGate, qualifiesGateStage, repairMissingGateRewards } from "./hunterGateRewards";
import {
  activeGateStageId, gateWorkoutBinding, recordGateStage, refreshHunterGate, respondToGate,
  setGateOfferPrescription, visibleGateOffer, type GateMovePrescription, type GateWorkout, type HunterGate,
} from "./hunterGate";
import { buildGateStagePrescription, planGateStage, sanitizeGatePrescription } from "./hunterGateTraining";
import {
  applyBossDamageEvent, bossById, buildBossEncounterPlan, createInitialBossProgress,
  damageForBossStep, type BossBattleRecord, type BossId, type HunterBossSessionState,
} from "./hunterBoss";
import { workspaceKey } from "./workspace";
import { exerciseById } from "./exercises/library";
import { legacyJournalEntries, type JournalEntry } from "./journal";
import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  ActiveSessionState,
  AppState,
  Checkin,
  FitnessLevel,
  GymSchedule,
  HunterInstructor,
  HunterSessionState,
  Quest,
  SetPerformance,
  SummaryState,
  UserProfile,
  WorkoutRoutine,
  TrainingPreferences,
} from "./types";
import { restorePending, recoverInterruptedRestore } from "./backup";
import { persistDemoGender, setDemoGender } from "./assets/gender";
import { persistGuestMode } from "./guest";
import { initialState, readSavedState, validateSavedState } from "./savedState";
import { defaultQuestsFor } from "./data";
import type { Session } from "./engine/builder";
import { estimateCalories, parseTarget, xpForMove } from "./engine/xp";
import { awardHunterXp, isXpAmount, playerXpRequirement, studioXpAmount, weeklySpecialXp, workoutXpAllowance, workoutXpRemaining } from "./hunterXp";
import { generateDay, recalibrateDay } from "./day/engine";
import { buildHistory } from "./day/history";
import {
  creditMissionProgress, creditProgress, creditSleepProgress, creditWorkoutProgress, habitReward,
  questHabits, restoreProgressionClaims, type ProgressionWorkout,
} from "./progression";
import { scheduledRoutineId } from "./scheduledRoutine";
import { normalizeVoiceCoachPrefs, type VoiceCoachPreferences } from "./visionVoiceCoach";
import { getWorkoutActivity, workoutDateKey, workoutScheduleHistory } from "./workoutActivity";
import type { AdaptiveInput, DailyMission, DailyPlan, DayRecord } from "./day/types";

const STORAGE_KEY = "leveluplife.v1";

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function flattenSession(s: Session): string[] {
  return [...s.warmup, ...s.main, ...s.cooldown].map((m) => m.id);
}

function createActiveSession(session: Session, activityId: string, startedAt: number, options?: {
  forceProtocol?: string;
  hunterGate?: GateWorkout;
}): ActiveSessionState {
  return {
    activityId, startedAt, order: flattenSession(session), cursor: 0, currentSet: 1, inRest: false,
    completed: [], completedPositions: [], workingPositions: [], skipped: [], ...options, session,
  };
}

function completedPositions(active: ActiveSessionState): number[] {
  if (active.completedPositions) return active.completedPositions;
  const remaining = new Set(active.completed);
  return active.order.flatMap((id, index) => remaining.delete(id) ? [index] : []);
}

function trackWorkingSet(active: ActiveSessionState, performance?: SetPerformance) {
  const positions = active.workingPositions ?? completedPositions(active);
  if (performance?.kind === "Warm-up" || positions.includes(active.cursor)) return positions;
  return [...positions, active.cursor];
}

function restoreActiveSession<T extends ActiveSessionState>(active: T | null | undefined): T | null {
  if (!active) return null;
  const available = (id: string) => Boolean(exerciseById(id));
  if (active.order.every(available)) return active;
  const positionMap = new Map<number, number>();
  const order = active.order.filter((id, index) => {
    if (!available(id)) return false;
    positionMap.set(index, positionMap.size);
    return true;
  });
  const remap = (positions: number[]) => positions
    .filter((index) => positionMap.has(index))
    .map((index) => positionMap.get(index)!);
  const positions = remap(completedPositions(active));
  const cursor = active.order.slice(0, active.cursor).filter(available).length;
  if (cursor >= order.length) return null;
  const currentAvailable = available(active.order[active.cursor]);
  const session = { ...active.session };
  for (const phase of ["warmup", "main", "cooldown"] as const) {
    session[phase] = session[phase].filter(move => available(move.id));
  }
  return { ...active, session, order, cursor, completedPositions: positions,
    completed: positions.map((position) => order[position]),
    workingPositions: active.workingPositions && remap(active.workingPositions),
    currentSet: currentAvailable ? active.currentSet : 1,
    inRest: currentAvailable && active.inRest };
}

function enterRestIn<T extends ActiveSessionState>(a: T | null | undefined): T | null {
  return a ? { ...a, inRest: true } : null;
}

function exitRestIn<T extends ActiveSessionState>(a: T | null | undefined): T | null {
  if (!a) return null;
  return { ...a, inRest: false, cursor: Math.min(a.order.length - 1, a.cursor + 1), currentSet: 1 };
}

function bumpSetIn<T extends ActiveSessionState>(a: T | null | undefined, performance?: SetPerformance): T | null {
  if (!a || a.inRest) return a ?? null;
  const loggedSets = [...(a.loggedSets ?? []), { exerciseId: a.order[a.cursor], ...performance }];
  const workingPositions = trackWorkingSet(a, performance);
  return { ...a, loggedSets, workingPositions, currentSet: a.currentSet + 1 };
}

function completeMoveIn<T extends ActiveSessionState>(a: T | null | undefined, performance?: SetPerformance): T | null {
  if (!a || a.inRest) return a ?? null;
  const id = a.order[a.cursor];
  const positions = completedPositions(a);
  if (positions.includes(a.cursor)) return a;
  const loggedSets = [...(a.loggedSets ?? []), { exerciseId: id, ...performance }];
  return {
    ...a,
    loggedSets,
    completed: [...a.completed, id],
    workingPositions: trackWorkingSet(a, performance),
    completedPositions: [...positions, a.cursor],
    currentSet: 1,
  };
}

function skipMoveIn<T extends ActiveSessionState>(a: T | null | undefined): T | null {
  if (!a) return null;
  const id = a.order[a.cursor];
  return { ...a, skipped: [...a.skipped, id], currentSet: 1 };
}

function finishWorkoutIn(
  s: AppState,
  a: ActiveSessionState,
  sessionKey: "activeSession" | "hunterSession" | "bossSession",
  finishedAt: Date,
  date: string,
  planDate: string,
  rolls: Readonly<{ rarity: number; item: number }>,
): AppState {
  const activityId = a.activityId ?? `workout:legacy:${a.startedAt}:${a.session.id}`;
  if (s.workoutHistory.some((workout) => workout.activityId === activityId) ||
      Object.hasOwn(s.hunterXpRewards ?? {}, activityId)) {
    return { ...s, [sessionKey]: null };
  }
  const allMoves = [...a.session.warmup, ...a.session.main, ...a.session.cooldown];
  const completedSet = new Set(completedPositions(a));
  const completedMoves = allMoves.filter((_, index) => completedSet.has(index));
  const completionPct = allMoves.length ? completedMoves.length / allMoves.length : 0;
  const partial = completionPct < 0.7;
  let xpEarned = completedMoves.reduce((sum, m) => sum + xpForMove(m), 0);
  if (partial) xpEarned = Math.round(xpEarned * 0.5);
  xpEarned = isXpAmount(xpEarned) ? Math.min(xpEarned, workoutXpRemaining(s, date)) : 0;
  const durationSec = Math.round((finishedAt.getTime() - a.startedAt) / 1000);
  const patternHits: Record<string, number> = {};
  for (const m of completedMoves) patternHits[m.pattern] = (patternHits[m.pattern] ?? 0) + 1;

  const summary: SummaryState = {
    activityId,
    date,
    loggedSets: a.loggedSets ?? [],
    protocolId: a.session.protocolId,
    protocolName: a.session.protocolName,
    durationSec,
    totalMoves: allMoves.length,
    completedMoves: completedMoves.length,
    skippedMoves: a.skipped.length,
    xpEarned,
    caloriesEst: estimateCalories(durationSec, s.profile?.weight),
    patternHits,
    partial,
  };

  const quests = !partial
    ? s.quests.map((q) => (q.id === "workout" ? { ...q, done: true } : q))
    : s.quests;

  const recent = [...s.recentCompletion, completionPct].slice(-3);
  let boost: -1 | 0 | 1 = s.adaptiveBoost;
  if (recent.length === 3 && recent.every((p) => p >= 0.9)) boost = 1;
  else if (recent.slice(-2).every((p) => p <= 0.5)) boost = -1;
  else if (recent.length >= 2 && recent.slice(-2).every((p) => p >= 0.7)) boost = 0;

  const plan = s.dailyPlan;
  const workoutMission = plan?.missions.find((m) =>
    m.kind === "workout" && m.protocolId === summary.protocolId && !m.done,
  );
  const dailyPlan = !partial && plan?.date === planDate && workoutMission
    ? { ...plan, missions: plan.missions.map((m) =>
        m.id === workoutMission.id ? { ...m, done: true } : m,
      ) }
    : plan;
  const working = new Set(a.workingPositions ?? completedSet);
  const exercises = partial ? [] : a.session.main.flatMap((move, index) => {
    const position = index + a.session.warmup.length;
    if (!completedSet.has(position) || !working.has(position)) return [];
    const exercise = exerciseById(move.id);
    return exercise ? [exercise] : [];
  });
  const scheduledId = scheduledRoutineId(s, finishedAt);
  const progressed = creditWorkoutProgress(s, {
    id: activityId,
    date,
    label: summary.protocolName,
    exercises,
    scheduled: Boolean(scheduledId && summary.protocolId === `routine-${scheduledId}`),
  });
  const credited = awardHunterXp(progressed, {
    id: activityId, date, label: summary.protocolName,
    amount: xpEarned, source: "workout",
  }, finishedAt.toISOString());

  if (credited === progressed) summary.xpEarned = 0;

  let hunterGate = a.hunterGate ? recordGateStage(s.hunterGate, a, activityId, finishedAt.getTime(),
    !partial && exercises.length > 0 && exercises.length === a.session.main.length &&
    qualifiesGateStage(s.hunterGate, a.hunterGate.offerId, progressed.progressionRewards?.[activityId])) : s.hunterGate;
  const finished: AppState = {
    ...credited,
    lastMoves: a.order,
    quests,
    dailyPlan,
    adaptiveBoost: boost,
    recentCompletion: recent,
    [sessionKey]: null,
    lastSummary: summary,
    workoutHistory: [summary, ...s.workoutHistory],
  };
  if (hunterGate && hunterGate !== s.hunterGate) {
    const nextOffer = a.hunterGate
      ? hunterGate.weeks.flatMap(week => week.offers).find(offer => offer.id === a.hunterGate!.offerId)
      : undefined;
    if (nextOffer?.status === "accepted") {
      const stageKey = activeGateStageId(nextOffer);
      if (!nextOffer.prescriptions?.[stageKey]) {
        hunterGate = setGateOfferPrescription(
          hunterGate,
          nextOffer.id,
          buildGateStagePrescription(finished, nextOffer, finishedAt.getTime()),
        );
      }
    }
    return creditClearedGate(finished, hunterGate, activityId, s.level, date, finishedAt.toISOString(), rolls);
  }
  return finished;
}

function creditDailyMission(state: AppState, mission: DailyMission, date: string): AppState {
  const rewarded = creditMissionProgress(state, mission, date);
  return rewarded === state ? state : awardHunterXp(rewarded, {
    id: `mission:${date}:${mission.id}`, date, label: mission.title,
    amount: mission.xp, source: "mission",
  }, new Date().toISOString());
}

function recordFor(plan: DailyPlan): DayRecord {
  const done = plan.missions.filter((m) => m.done);
  return {
    date: plan.date,
    completed: done.length,
    total: plan.missions.length,
    stats: done.map((m) => m.stat),
    workout: done.some((m) => m.kind === "workout"),
    recoveryMode: plan.recoveryMode,
  };
}

function applyBossStepDamage(
  s: AppState,
  nextSession: HunterBossSessionState,
  prevCursor: number,
  prevSet: number,
  now: number,
): AppState {
  const progress = s.hunterBoss ?? createInitialBossProgress();
  const bossId = nextSession.bossBattle.bossId;
  const record = progress.battles[bossId];
  if (!record || record.battleId !== nextSession.bossBattle.battleId) {
    return { ...s, bossSession: nextSession };
  }
  const allMoves = [...nextSession.session.warmup, ...nextSession.session.main, ...nextSession.session.cooldown];
  const move = allMoves[prevCursor];
  if (!move) return { ...s, bossSession: nextSession };
  const parsed = parseTarget(move.reps);
  const moveSets = parsed.kind === "reps" ? Math.max(1, parsed.sets) : Math.max(1, parsed.sets ?? 1);
  const dmg = damageForBossStep(bossId, nextSession.experience, prevCursor, prevSet, allMoves.length, moveSets);
  const eventId = `${record.battleId}:set:${prevCursor}:${prevSet}`;
  const updated = applyBossDamageEvent(record, eventId, dmg, now);
  const newlyDefeated = updated.status === "completed" && record.status !== "completed";
  return {
    ...s,
    bossSession: nextSession,
    hunterBoss: {
      ...progress,
      battles: { ...progress.battles, [bossId]: updated },
      defeatedCounts: newlyDefeated
        ? { ...progress.defeatedCounts, [bossId]: (progress.defeatedCounts[bossId] ?? 0) + 1 }
        : progress.defeatedCounts,
    },
  };
}

interface Ctx {
  hydrated: boolean;
  state: AppState;
  setProfile: (p: UserProfile) => void;
  setMotivation: (m: UserProfile["motivation"]) => void;
  setDemoGenderDefault: (g: UserProfile["gender"]) => void;
  completeQuest: (id: string) => void;
  acknowledgeHunterPromotion: (id: string) => void;
  setCheckin: (c: Checkin) => void;
  logSitting: (h: number) => void;
  /** Daily check-in → generates today's adaptive plan. */
  submitDailyReport: (input: Omit<AdaptiveInput, "date">) => void;
  /** Re-run the engine for the still-open missions only. */
  recalibrateToday: (input?: Omit<AdaptiveInput, "date">) => void;
  completeMission: (id: string, date: string) => void;
  creditSleepLog: (entryId: string, date: string, hours: number) => void;
  syncStudioWorkouts: (workouts: ProgressionWorkout[]) => void;
  logWater: () => void;
  gateNow: number;
  gateSaved: boolean;
  savedGate: HunterGate | undefined;
  refreshGate: () => void;
  setGateOffers: (enabled: boolean) => void;
  respondToGateOffer: (id: string, action: "accept" | "decline" | "abandon") => void;
  startGateStage: (id: string, studio: ProgressionWorkout[]) => void;
  customizeGateStage: (id: string, moves: GateMovePrescription[]) => void;
  resetGateStagePrescription: (id: string) => void;
  setExperienceLevel: (level: FitnessLevel) => void;
  setHunterInstructor: (instructor: HunterInstructor) => void;
  setVoiceCoach: (voiceCoach: VoiceCoachPreferences) => void;
  clearHunterSession: () => void;
  completeHunterMove: (performance?: SetPerformance) => void;
  skipHunterMove: () => void;
  bumpHunterSet: (performance?: SetPerformance) => void;
  enterHunterRest: () => void;
  exitHunterRest: () => void;
  finishHunterSession: () => void;
  startBossBattle: (bossId: BossId) => void;
  pauseBossBattle: () => void;
  resumeBossBattle: (bossId?: BossId) => void;
  abandonBossBattle: (bossId: BossId) => void;
  completeBossMove: (performance?: SetPerformance) => void;
  skipBossMove: () => void;
  bumpBossSet: (performance?: SetPerformance) => void;
  enterBossRest: () => void;
  exitBossRest: () => void;
  finishBossBattle: () => void;
  startMission: (s: Session, opts?: { forceProtocol?: string }) => void;
  clearActiveSession: () => void;
  completeCurrentMove: (performance?: SetPerformance) => void;
  skipCurrentMove: () => void;
  bumpSet: (performance?: SetPerformance) => void;
  enterRest: () => void;
  exitRest: () => void;
  finishMission: () => void;
  savedHunterInventory: HunterInventory | undefined;
  savedHunterTitles: HunterTitles | undefined;
  savedHunterXpRewards: AppState["hunterXpRewards"];
  titlesSaved: boolean;
  purchaseHunterItem: (id: string) => void;
  equipHunterTitle: (id: string) => void;
  inventorySaved: boolean;
  inventorySaveError: "storage" | "changed" | null;
  retryInventorySave: () => void;
  openHunterChest: (id: string) => void;
  equipHunterItem: (id: string) => void;
  daysSinceLastWorkout: number;
  workoutActivity: ReturnType<typeof getWorkoutActivity>;
  saveRoutine: (routine: WorkoutRoutine) => void;
  deleteRoutine: (id: string) => void;
  toggleFavoriteExercise: (id: string) => void;
  setGymSchedule: (schedule: GymSchedule) => void;
  setTrainingPreferences: (preferences: TrainingPreferences) => void;
  setMuscleTarget: (muscle: string, sets: number) => void;
  saveJournalEntry: (entry: JournalEntry) => void;
  deleteJournalEntry: (id: string) => void;
  setAppearance: (appearance: NonNullable<AppState["appearance"]>) => void;
  resetAll: () => void;
  workoutXpUncertain: boolean;
  dailyWorkoutXp: ReturnType<typeof workoutXpAllowance>;
  specialXpThisWeek: number;
  xpForNextLevel: number;
  progressPct: number;
}

const AppCtx = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [savedState, setState] = useState<AppState>(initialState);
  const [workoutDate, setWorkoutDate] = useState(() => workoutDateKey());
  const [dailyDate, setDailyDate] = useState(today);
  const { workoutHistory, gymSchedule, workoutScheduleHistory: scheduleHistory } = savedState;
  const workoutActivity = useMemo(() => getWorkoutActivity({
    workoutHistory, gymSchedule, workoutScheduleHistory: scheduleHistory,
  }, workoutDate), [workoutHistory, gymSchedule, scheduleHistory, workoutDate]);
  const state = useMemo(() => ({
    ...savedState,
    streak: workoutActivity.streak,
    lastSessionDate: workoutActivity.lastSessionDate,
  }), [savedState, workoutActivity]);

  useEffect(() => {
    const refresh = () => {
      setWorkoutDate(workoutDateKey());
      setDailyDate(today());
    };
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const [hydrated, setHydrated] = useState(false);
  const [gateNow, setGateNow] = useState(0);
  const [savedGate, setSavedGate] = useState<HunterGate>();
  const [savedHunterInventory, setSavedHunterInventory] = useState<HunterInventory>();
  const [savedHunterTitles, setSavedHunterTitles] = useState<HunterTitles>();
  const [savedHunterXpRewards, setSavedHunterXpRewards] = useState<AppState["hunterXpRewards"]>();

  const refreshGate = useCallback(() => {
    const now = Date.now();
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    // Capture random samples outside the updater so React may retry it safely.
    const samples = crypto.getRandomValues(new Uint32Array(7));
    setGateNow(now);
    setState(current => {
      if (!current.onboarded || !current.profile) return current;
      let index = 0;
      const liveGateSession = current.hunterSession ?? current.activeSession;
      let gate = refreshHunterGate(current.hunterGate, now, current.profile, zone,
        () => samples[index++] / 2 ** 32, liveGateSession);
      const offer = visibleGateOffer(gate, now, liveGateSession);
      if (offer?.status === "accepted") {
        const stageKey = activeGateStageId(offer);
        if (!offer.prescriptions?.[stageKey]) {
          gate = setGateOfferPrescription(gate, offer.id, buildGateStagePrescription(current, offer, now));
        }
      }
      return gate === current.hunterGate ? current : { ...current, hunterGate: gate };
    });
  }, []);
  const syncStudioWorkouts = useCallback((workouts: ProgressionWorkout[]) => {
    setState((s) => workouts.reduce((current, workout) => {
      if (Object.hasOwn(current.progressionRewards ?? {}, workout.id)) return current;
      const progressed = creditWorkoutProgress(current, workout);
      if (progressed === current) return current;
      const amount = studioXpAmount(workout.exercises.length, workoutXpRemaining(current, workout.date));
      return awardHunterXp(progressed, {
        id: `hunter-xp:${workout.id}`, date: workout.date, label: workout.label,
        amount, source: "studio",
      }, new Date().toISOString());
    }, s));
  }, []);

  const [readError, setReadError] = useState(false);
  const [saveError, setSaveError] = useState<"storage" | "changed" | null>(null);
  const lastSavedRaw = useRef<string | null>(null);
  const [retrySave, setRetrySave] = useState(0);
  const lastSavedState = useRef<AppState | null>(null);
  const load = useCallback(() => {
    try {
      if (restorePending()) {
        void recoverInterruptedRestore().then(() => window.location.reload()).catch(() => setReadError(true));
        return;
      }
      const raw = localStorage.getItem(workspaceKey(STORAGE_KEY));
      if (raw !== null) {
        const stored = readSavedState(raw);
        const restoredPausedBoss: AppState["pausedBossSessions"] = stored.pausedBossSessions
          ? Object.fromEntries(
              Object.entries(stored.pausedBossSessions)
                .map(([k, sess]) => [k, restoreActiveSession(sess)])
                .filter((pair): pair is [BossId, HunterBossSessionState] => Boolean(pair[1])),
            )
          : undefined;
        const restored = restoreProgressionClaims({
          ...stored,
          activeSession: restoreActiveSession(stored.activeSession),
          hunterSession: restoreActiveSession(stored.hunterSession),
          bossSession: restoreActiveSession(stored.bossSession),
          pausedBossSessions: restoredPausedBoss,
        });
        const repairSamples = crypto.getRandomValues(new Uint32Array(2));
        const repaired = repairMissingGateRewards(restored, {
          rarity: repairSamples[0] / 2 ** 32,
          item: repairSamples[1] / 2 ** 32,
        });
        lastSavedState.current = restored;
        setSavedGate(restored.hunterGate);
        setSavedHunterInventory(restored.hunterInventory);
        setSavedHunterTitles(restored.hunterTitles);
        setSavedHunterXpRewards(restored.hunterXpRewards);
        setState(repaired);
      }
      lastSavedRaw.current = raw;
      setReadError(false);
      setHydrated(true);
    } catch {
      setReadError(true);
    }
  }, []);
  useEffect(load, [load]);

  useEffect(() => {
    if (!hydrated || savedState === lastSavedState.current) return;
    try {
      if (restorePending()) throw new Error("Restore in progress");
      if (lastSavedRaw.current !== localStorage.getItem(workspaceKey(STORAGE_KEY))) {
        setSaveError("changed");
        return;
      }
      validateSavedState(state);
      const raw = JSON.stringify(state);
      localStorage.setItem(workspaceKey(STORAGE_KEY), raw);
      lastSavedRaw.current = raw;
      persistGuestMode();
      persistDemoGender();
      lastSavedState.current = savedState;
      setSavedGate(savedState.hunterGate);
      setSavedHunterInventory(savedState.hunterInventory);
      setSavedHunterTitles(savedState.hunterTitles);
      setSavedHunterXpRewards(savedState.hunterXpRewards);
      setSaveError(null);
    } catch {
      setSaveError("storage");
    }
  }, [state, savedState, hydrated, retrySave]);

  useEffect(() => {
    if (!hydrated) return;
    if (state.checkin && state.checkin.date !== today()) {
      setState((s) => ({ ...s, checkin: null, sittingHoursToday: 0 }));
    }
  }, [dailyDate, hydrated, state.checkin]);

  // Day rollover: archive yesterday's plan into history, then clear it.
  useEffect(() => {
    if (!hydrated) return;
    const currentDate = today();
    if (state.dailyPlan && state.dailyPlan.date !== currentDate) {
      setState((s) => {
        if (!s.dailyPlan || s.dailyPlan.date === currentDate) return s;
        const records = [...s.dayRecords.filter((r) => r.date !== s.dailyPlan!.date), recordFor(s.dailyPlan)].slice(-14);
        return { ...s, dayRecords: records, dailyPlan: null, adaptiveInput: null };
      });
    }
  }, [dailyDate, hydrated, state.dailyPlan]);

  const value = useMemo<Ctx>(() => {
    const xpForNextLevel = playerXpRequirement(state);
    const dailyWorkoutXp = workoutXpAllowance(state, workoutDateKey(workoutActivity.today));
    return {
      hydrated,
      state,
      workoutXpUncertain: dailyWorkoutXp.uncertain,
      dailyWorkoutXp,
      specialXpThisWeek: weeklySpecialXp(state.hunterXpRewards, state.hunterGate, gateNow),
      xpForNextLevel,
      progressPct: Math.min(100, Math.round((state.xp / xpForNextLevel) * 100)),
      daysSinceLastWorkout: workoutActivity.daysSinceLastWorkout,
      workoutActivity,
      setProfile: (p) => {
        // Seed the demonstration gender preference from onboarding.
        setDemoGender(p.gender);
        setState((s) => ({
          ...s,
          profile: p,
          onboarded: true,
          quests: s.quests.length ? s.quests : defaultQuestsFor(p),
        }));
      },
      setMotivation: (m) =>
        setState((s) => (s.profile ? { ...s, profile: { ...s.profile, motivation: m } } : s)),
      setDemoGenderDefault: (g) => {
        setDemoGender(g);
        setState((s) => (s.profile ? { ...s, profile: { ...s.profile, gender: g } } : s));
      },
      completeQuest: (id) =>
        setState((s) => {
          const q = s.quests.find((x) => x.id === id);
          if (!q || q.done) return s;
          const newQuests: Quest[] = s.quests.map((x) =>
            x.id === id ? { ...x, done: true } : x,
          );
          const next = awardHunterXp({ ...s, quests: newQuests }, {
            id: `quest:${q.id}`, date: workoutDateKey(), label: q.title,
            amount: q.xp, source: "quest",
          }, new Date().toISOString());
          const habit = questHabits[q.id];
          return habit ? creditProgress(next, habitReward(habit, today(), q.title)) : next;
        }),
      acknowledgeHunterPromotion: id => setState(s => ({
        ...s,
        hunterPromotions: s.hunterPromotions?.map(promotion =>
          promotion.id === id && !promotion.celebratedAt
            ? { ...promotion, celebratedAt: new Date().toISOString() }
            : promotion,
        ),
      })),
      setCheckin: (c) => setState((s) => ({ ...s, checkin: { ...c, date: today() } })),
      submitDailyReport: (partial) =>
        setState((s) => {
          if (!s.profile) return s;
          const input: AdaptiveInput = { ...partial, date: today() };
          const history = buildHistory(s, getWorkoutActivity(s, workoutDateKey()));
          const dailyPlan = s.dailyPlan?.date === input.date
            ? recalibrateDay(s.profile, s.dailyPlan, input, history)
            : generateDay(s.profile, input, history);
          return { ...s, adaptiveInput: input, dailyPlan };
        }),
      recalibrateToday: (partial) =>
        setState((s) => {
          if (!s.profile) return s;
          const base = partial ?? s.adaptiveInput;
          if (!base) return s;
          const input: AdaptiveInput = { ...base, date: today() };
          const history = buildHistory(s, getWorkoutActivity(s, workoutDateKey()));
          const plan = s.dailyPlan?.date === input.date
            ? recalibrateDay(s.profile, s.dailyPlan, input, history)
            : generateDay(s.profile, input, history);
          return { ...s, adaptiveInput: input, dailyPlan: plan };
        }),
      completeMission: (id, date) => {
        const currentDate = today();
        setState((s) => {
          const plan = s.dailyPlan;
          const mission = plan?.missions.find((m) => m.id === id);
          if (date !== currentDate || plan?.date !== date || !mission || mission.done ||
              mission.kind === "workout" || mission.kind === "hydration") return s;
          const missions = plan.missions.map((m) => (m.id === id ? { ...m, done: true } : m));
          return creditDailyMission({ ...s, dailyPlan: { ...plan, missions } }, mission, date);
        });
      },
      logWater: () => {
        const date = today();
        setState((s) => {
          const plan = s.dailyPlan;
          const mission = plan?.missions.find((m) => m.kind === "hydration");
          if (plan?.date !== date || !mission || mission.done) return s;
          const target = mission.target ?? 6;
          const progress = Math.min(target, (mission.progress ?? 0) + 1);
          const done = progress >= target;
          const missions = plan.missions.map((m) =>
            m.id === mission.id ? { ...m, progress, done } : m,
          );
          const next = { ...s, dailyPlan: { ...plan, missions } };
          return done ? creditDailyMission(next, mission, date) : next;
        });
      },
      creditSleepLog: (entryId, date, hours) => {
        const currentDate = workoutDateKey();
        setState((s) => creditSleepProgress(s, entryId, date, hours, currentDate));
      },
      syncStudioWorkouts,
      gateNow,
      gateSaved: savedGate === state.hunterGate,
      savedGate,
      refreshGate,
      setGateOffers: enabled => setState(current => {
        const gate = current.hunterGate;
        return gate && gate.enabled !== enabled ? { ...current, hunterGate: { ...gate, enabled } } : current;
      }),
      respondToGateOffer: (id, action) => {
        const now = Date.now();
        setGateNow(now);
        setState(current => {
          const gate = current.hunterGate;
          if (!gate || gate !== savedGate) return current;
          let next = respondToGate(gate, id, action, now);
          if (next === gate) return current;
          if (action === "accept" && current.profile) {
            const acceptedOffer = next.weeks.flatMap(week => week.offers).find(offer => offer.id === id);
            if (acceptedOffer?.status === "accepted") {
              next = setGateOfferPrescription(next, id, buildGateStagePrescription(current, acceptedOffer, now));
            }
          }
          return { ...current, hunterGate: next };
        });
      },
      startGateStage: (id, studio) => {
        const now = Date.now();
        const activityId = `workout:${crypto.randomUUID()}`;
        setGateNow(now);
        setState(current => {
          const gate = current.hunterGate;
          if (current.hunterSession || !gate || gate !== savedGate) return current;
          const offer = visibleGateOffer(gate, now, current.hunterSession);
          if (offer?.id !== id || offer.status !== "accepted") return current;
          const result = planGateStage(current, gate, offer, now, studio);
          if (!("workout" in result)) return current;
          const stageKey = activeGateStageId(offer);
          const nextGate = offer.prescriptions?.[stageKey]
            ? gate
            : setGateOfferPrescription(gate, offer.id, result.workout.prescription);
          const hunterSession: HunterSessionState = {
            ...createActiveSession(result.workout.session, activityId, now, {
              hunterGate: gateWorkoutBinding(offer),
            }),
            hunterGate: gateWorkoutBinding(offer),
            experience: result.workout.experience,
          };
          return {
            ...current,
            hunterGate: nextGate,
            hunterSession,
          };
        });
      },
      customizeGateStage: (id, moves) => {
        const now = Date.now();
        setGateNow(now);
        setState(current => {
          const gate = current.hunterGate;
          if (!gate || gate !== savedGate) return current;
          const offer = gate.weeks.flatMap(week => week.offers).find(candidate => candidate.id === id);
          if (!offer || offer.status !== "accepted") return current;
          const prescription = sanitizeGatePrescription(offer, current, moves);
          if (!prescription) return current;
          return { ...current, hunterGate: setGateOfferPrescription(gate, id, prescription) };
        });
      },
      resetGateStagePrescription: (id) => {
        const now = Date.now();
        setGateNow(now);
        setState(current => {
          const gate = current.hunterGate;
          if (!gate || gate !== savedGate || !current.profile) return current;
          const offer = gate.weeks.flatMap(week => week.offers).find(candidate => candidate.id === id);
          if (!offer || offer.status !== "accepted") return current;
          const prescription = buildGateStagePrescription(current, offer, now);
          return { ...current, hunterGate: setGateOfferPrescription(gate, id, prescription) };
        });
      },
      setExperienceLevel: (level) => {
        const now = Date.now();
        setGateNow(now);
        setState(current => {
          if (!current.profile || current.profile.level === level) return current;
          const updated: AppState = { ...current, profile: { ...current.profile, level } };
          const gate = updated.hunterGate;
          const offer = visibleGateOffer(gate, now, updated.hunterSession);
          if (gate && offer?.status === "accepted" && updated.hunterSession?.hunterGate?.offerId !== offer.id) {
            const stageKey = activeGateStageId(offer);
            if (!offer.prescriptions?.[stageKey]?.customized) {
              return {
                ...updated,
                hunterGate: setGateOfferPrescription(gate, offer.id, buildGateStagePrescription(updated, offer, now)),
              };
            }
          }
          return updated;
        });
      },
      setHunterInstructor: (hunterInstructor) =>
        setState((s) => (s.hunterInstructor === hunterInstructor ? s : { ...s, hunterInstructor })),
      setVoiceCoach: (voiceCoach) => {
        const clean = normalizeVoiceCoachPrefs(voiceCoach);
        setState((s) => ({ ...s, voiceCoach: clean }));
      },
      clearHunterSession: () => setState((s) => ({ ...s, hunterSession: null })),
      enterHunterRest: () => setState((s) => (s.hunterSession ? { ...s, hunterSession: enterRestIn(s.hunterSession) } : s)),
      exitHunterRest: () => setState((s) => (s.hunterSession ? { ...s, hunterSession: exitRestIn(s.hunterSession) } : s)),
      bumpHunterSet: (performance) =>
        setState((s) => (s.hunterSession ? { ...s, hunterSession: bumpSetIn(s.hunterSession, performance) } : s)),
      completeHunterMove: (performance) =>
        setState((s) => (s.hunterSession ? { ...s, hunterSession: completeMoveIn(s.hunterSession, performance) } : s)),
      skipHunterMove: () =>
        setState((s) => (s.hunterSession ? { ...s, hunterSession: skipMoveIn(s.hunterSession) } : s)),
      finishHunterSession: () => {
        const finishedAt = new Date();
        const date = workoutDateKey(finishedAt);
        const planDate = finishedAt.toISOString().slice(0, 10);
        const samples = crypto.getRandomValues(new Uint32Array(2));
        const rolls = { rarity: samples[0] / 2 ** 32, item: samples[1] / 2 ** 32 };
        setState((s) => (s.hunterSession ? finishWorkoutIn(s, s.hunterSession, "hunterSession", finishedAt, date, planDate, rolls) : s));
      },
      startBossBattle: (bossId) => {
        const boss = bossById(bossId);
        if (!boss?.playable) return;
        const now = Date.now();
        const freshBattleId = `boss:${bossId}:${crypto.randomUUID()}`;
        const activityId = `workout:${crypto.randomUUID()}`;
        setState(current => {
          const progress = current.hunterBoss ?? createInitialBossProgress();
          const battles = { ...progress.battles };
          const pausedMap = { ...(current.pausedBossSessions ?? {}) };

          // Stash another ongoing boss session safely instead of overwriting it.
          const currentBossSession = current.bossSession;
          if (currentBossSession && currentBossSession.bossBattle.bossId !== bossId) {
            const prevBossId = currentBossSession.bossBattle.bossId;
            const prevRec = battles[prevBossId];
            if (prevRec && prevRec.battleId === currentBossSession.bossBattle.battleId &&
                (prevRec.status === "active" || prevRec.status === "paused")) {
              pausedMap[prevBossId] = currentBossSession;
              battles[prevBossId] = { ...prevRec, status: "paused", updatedAt: now };
            }
          }

          const existing = battles[bossId];
          const savedOtherSession = currentBossSession?.bossBattle.bossId === bossId
            ? currentBossSession
            : pausedMap[bossId];
          if (savedOtherSession && existing && existing.battleId === savedOtherSession.bossBattle.battleId &&
              (existing.status === "active" || existing.status === "paused")) {
            delete pausedMap[bossId];
            battles[bossId] = existing.status === "paused" ? { ...existing, status: "active", updatedAt: now } : existing;
            return {
              ...current,
              bossSession: savedOtherSession,
              pausedBossSessions: Object.keys(pausedMap).length ? pausedMap : undefined,
              hunterBoss: { ...progress, battles },
            };
          }

          delete pausedMap[bossId];
          const plan = buildBossEncounterPlan(bossId, current);
          const session: HunterBossSessionState = {
            ...createActiveSession(plan.session, activityId, now),
            bossBattle: { bossId, battleId: freshBattleId },
            experience: plan.experience,
          };
          const record: BossBattleRecord = {
            battleId: freshBattleId,
            bossId,
            status: "active",
            experience: plan.experience,
            maxHp: plan.maxHp,
            currentHp: plan.maxHp,
            appliedEvents: [],
            completedSets: 0,
            totalSets: plan.totalSets,
            startedAt: now,
            updatedAt: now,
          };
          battles[bossId] = record;
          return {
            ...current,
            bossSession: session,
            pausedBossSessions: Object.keys(pausedMap).length ? pausedMap : undefined,
            hunterBoss: {
              ...progress,
              battles,
            },
          };
        });
      },
      pauseBossBattle: () => {
        const now = Date.now();
        setState(current => {
          const bossSession = current.bossSession;
          const progress = current.hunterBoss;
          if (!bossSession || !progress) return current;
          const bossId = bossSession.bossBattle.bossId;
          const record = progress.battles[bossId];
          if (!record || record.battleId !== bossSession.bossBattle.battleId || record.status !== "active") {
            return current;
          }
          return {
            ...current,
            hunterBoss: {
              ...progress,
              battles: { ...progress.battles, [bossId]: { ...record, status: "paused", updatedAt: now } },
            },
          };
        });
      },
      resumeBossBattle: (targetBossId) => {
        const now = Date.now();
        setState(current => {
          const progress = current.hunterBoss;
          if (!progress) return current;
          const bossId = targetBossId ?? current.bossSession?.bossBattle.bossId;
          if (!bossId) return current;
          const battles = { ...progress.battles };
          const pausedMap = { ...(current.pausedBossSessions ?? {}) };

          const candidate = current.bossSession?.bossBattle.bossId === bossId
            ? current.bossSession
            : pausedMap[bossId];
          const record = battles[bossId];
          if (!candidate || !record || record.battleId !== candidate.bossBattle.battleId ||
              (record.status !== "paused" && record.status !== "active")) {
            return current;
          }

          if (current.bossSession && current.bossSession.bossBattle.bossId !== bossId) {
            const prevBossId = current.bossSession.bossBattle.bossId;
            const prevRec = battles[prevBossId];
            if (prevRec && prevRec.battleId === current.bossSession.bossBattle.battleId &&
                (prevRec.status === "active" || prevRec.status === "paused")) {
              pausedMap[prevBossId] = current.bossSession;
              battles[prevBossId] = { ...prevRec, status: "paused", updatedAt: now };
            }
          }

          delete pausedMap[bossId];
          battles[bossId] = { ...record, status: "active", updatedAt: now };
          return {
            ...current,
            bossSession: candidate,
            pausedBossSessions: Object.keys(pausedMap).length ? pausedMap : undefined,
            hunterBoss: { ...progress, battles },
          };
        });
      },
      abandonBossBattle: (bossId) => {
        const now = Date.now();
        setState(current => {
          const progress = current.hunterBoss ?? createInitialBossProgress();
          const record = progress.battles[bossId];
          const clearedSession = current.bossSession?.bossBattle.bossId === bossId ? null : current.bossSession;
          const pausedMap = { ...(current.pausedBossSessions ?? {}) };
          const hadPaused = Object.hasOwn(pausedMap, bossId);
          delete pausedMap[bossId];
          const nextPaused = Object.keys(pausedMap).length ? pausedMap : undefined;

          if (!record || record.status === "completed" || record.status === "abandoned") {
            return clearedSession === current.bossSession && !hadPaused
              ? current
              : { ...current, bossSession: clearedSession, pausedBossSessions: nextPaused };
          }
          return {
            ...current,
            bossSession: clearedSession,
            pausedBossSessions: nextPaused,
            hunterBoss: {
              ...progress,
              battles: { ...progress.battles, [bossId]: { ...record, status: "abandoned", updatedAt: now } },
            },
          };
        });
      },
      enterBossRest: () =>
        setState((s) => (s.bossSession ? { ...s, bossSession: enterRestIn(s.bossSession) } : s)),
      exitBossRest: () =>
        setState((s) => (s.bossSession ? { ...s, bossSession: exitRestIn(s.bossSession) } : s)),
      bumpBossSet: (performance) => {
        const now = Date.now();
        setState((s) => {
          if (!s.bossSession || s.bossSession.inRest) return s;
          const nextSession = bumpSetIn(s.bossSession, performance);
          if (!nextSession) return s;
          return applyBossStepDamage(s, nextSession, s.bossSession.cursor, s.bossSession.currentSet, now);
        });
      },
      completeBossMove: (performance) => {
        const now = Date.now();
        setState((s) => {
          if (!s.bossSession || s.bossSession.inRest) return s;
          const nextSession = completeMoveIn(s.bossSession, performance);
          if (!nextSession || nextSession === s.bossSession) return s;
          return applyBossStepDamage(s, nextSession, s.bossSession.cursor, s.bossSession.currentSet, now);
        });
      },
      skipBossMove: () =>
        setState((s) => (s.bossSession ? { ...s, bossSession: skipMoveIn(s.bossSession) } : s)),
      finishBossBattle: () => {
        const finishedAt = new Date();
        const date = workoutDateKey(finishedAt);
        const planDate = finishedAt.toISOString().slice(0, 10);
        const samples = crypto.getRandomValues(new Uint32Array(2));
        const rolls = { rarity: samples[0] / 2 ** 32, item: samples[1] / 2 ** 32 };
        setState((s) => {
          if (!s.bossSession) return s;
          const bossSession = s.bossSession;
          const finished = finishWorkoutIn(s, bossSession, "bossSession", finishedAt, date, planDate, rolls);
          const progress = finished.hunterBoss;
          if (!progress) return finished;
          const bossId = bossSession.bossBattle.bossId;
          const record = progress.battles[bossId];
          if (!record || record.battleId !== bossSession.bossBattle.battleId || record.status === "completed") {
            return finished;
          }
          const resolvedStatus = record.currentHp === 0 ? "completed" : "abandoned";
          const defeatedCounts = resolvedStatus === "completed"
            ? { ...progress.defeatedCounts, [bossId]: (progress.defeatedCounts[bossId] ?? 0) + 1 }
            : progress.defeatedCounts;
          return {
            ...finished,
            hunterBoss: {
              ...progress,
              defeatedCounts,
              battles: {
                ...progress.battles,
                [bossId]: {
                  ...record,
                  status: resolvedStatus,
                  updatedAt: finishedAt.getTime(),
                  completedAt: resolvedStatus === "completed" ? finishedAt.getTime() : undefined,
                },
              },
            },
          };
        });
      },
      logSitting: (h) =>
        setState((s) => ({ ...s, sittingHoursToday: Math.max(0, Math.min(16, h)) })),
      startMission: (session, opts) => {
        const activityId = `workout:${crypto.randomUUID()}`;
        const startedAt = Date.now();
        setState(s => s.activeSession ? s : {
          ...s, activeSession: createActiveSession(session, activityId, startedAt, opts),
        });
      },
      clearActiveSession: () => setState((s) => ({ ...s, activeSession: null })),
      enterRest: () => setState((s) => (s.activeSession ? { ...s, activeSession: enterRestIn(s.activeSession) } : s)),
      exitRest: () => setState((s) => (s.activeSession ? { ...s, activeSession: exitRestIn(s.activeSession) } : s)),
      bumpSet: (performance) =>
        setState((s) => (s.activeSession ? { ...s, activeSession: bumpSetIn(s.activeSession, performance) } : s)),
      completeCurrentMove: (performance) =>
        setState((s) => (s.activeSession ? { ...s, activeSession: completeMoveIn(s.activeSession, performance) } : s)),
      skipCurrentMove: () =>
        setState((s) => (s.activeSession ? { ...s, activeSession: skipMoveIn(s.activeSession) } : s)),
      savedHunterInventory,
      savedHunterTitles,
      savedHunterXpRewards,
      titlesSaved: savedHunterTitles === state.hunterTitles,
      purchaseHunterItem: id => {
        const now = new Date().toISOString();
        setState(current => {
          const inventory = current.hunterInventory;
          if (inventory !== savedHunterInventory) return current;
          const next = purchaseStoreItem(inventory, id, now);
          return next === inventory ? current : { ...current, hunterInventory: next };
        });
      },
      equipHunterTitle: id => setState(current => {
        if (current.hunterTitles !== savedHunterTitles) return current;
        const next = toggleHunterTitle({ hunterTitles: current.hunterTitles, hunterXpRewards: savedHunterXpRewards }, id);
        return next === current.hunterTitles ? current : { ...current, hunterTitles: next };
      }),
      inventorySaved: savedHunterInventory === state.hunterInventory,
      inventorySaveError: savedHunterInventory === state.hunterInventory && savedHunterTitles === state.hunterTitles ? null : saveError,
      retryInventorySave: () => setRetrySave(count => count + 1),
      openHunterChest: id => {
        const openedAt = new Date().toISOString();
        setState(current => {
          const inventory = current.hunterInventory;
          if (!inventory || inventory !== savedHunterInventory) return current;
          const next = openInventoryChest(inventory, id, openedAt);
          return next === inventory ? current : { ...current, hunterInventory: next };
        });
      },
      equipHunterItem: id => setState(current => {
        const inventory = current.hunterInventory;
        if (!inventory || inventory !== savedHunterInventory) return current;
        const next = toggleInventoryItem(inventory, id);
        return next === inventory ? current : { ...current, hunterInventory: next };
      }),
      finishMission: () => {
        const finishedAt = new Date();
        const date = workoutDateKey(finishedAt);
        const planDate = finishedAt.toISOString().slice(0, 10);
        // Capture samples once so concurrent React renders cannot reroll the outcome.
        const samples = crypto.getRandomValues(new Uint32Array(2));
        const rolls = { rarity: samples[0] / 2 ** 32, item: samples[1] / 2 ** 32 };
        setState((s) => (s.activeSession ? finishWorkoutIn(s, s.activeSession, "activeSession", finishedAt, date, planDate, rolls) : s));
      },
      saveRoutine: (routine) =>
        setState((s) => ({
          ...s,
          routines: s.routines.some(({ id }) => id === routine.id)
            ? s.routines.map((saved) => (saved.id === routine.id ? routine : saved))
            : [...s.routines, routine],
        })),
      deleteRoutine: (id) =>
        setState((s) => {
          const gymSchedule = {
            ...s.gymSchedule,
            week: s.gymSchedule.week.map((value) => (value === id ? "" : value)),
            rotation: s.gymSchedule.rotation.filter((value) => value !== id),
          };
          return {
            ...s,
            routines: s.routines.filter((routine) => routine.id !== id),
            gymSchedule,
            workoutScheduleHistory: workoutScheduleHistory(s, gymSchedule, workoutDateKey()),
          };
        }),
      toggleFavoriteExercise: (id) =>
        setState((s) => ({
          ...s,
          favoriteExerciseIds: s.favoriteExerciseIds.includes(id)
            ? s.favoriteExerciseIds.filter((favorite) => favorite !== id)
            : [...s.favoriteExerciseIds, id],
        })),
      setGymSchedule: (gymSchedule) => setState((s) => ({
        ...s,
        gymSchedule,
        workoutScheduleHistory: workoutScheduleHistory(s, gymSchedule, workoutDateKey()),
      })),
      setTrainingPreferences: (trainingPreferences) => setState((s) => ({ ...s, trainingPreferences })),
      setMuscleTarget: (muscle, sets) => setState(s => ({ ...s, muscleTargets: { ...s.muscleTargets, [muscle]: sets } })),
      saveJournalEntry: (entry) => setState((s) => {
        const current = s.journalEntries ?? legacyJournalEntries(s.journalNotes);
        return { ...s, journalNotes: {}, journalEntries: [...current.filter((note) => note.id !== entry.id), entry] };
      }),
      deleteJournalEntry: (id) => setState((s) => ({
        ...s, journalNotes: {}, journalEntries: (s.journalEntries ?? legacyJournalEntries(s.journalNotes)).filter(note => note.id !== id),
      })),
      setAppearance: appearance => setState(s => ({ ...s, appearance })),
      resetAll: () => {
        try {
          localStorage.removeItem(workspaceKey(STORAGE_KEY));
          lastSavedRaw.current = null;
        } catch {}
        setState(initialState);
      },
    };
  }, [state, hydrated, workoutActivity, syncStudioWorkouts, gateNow, savedGate, savedHunterInventory, savedHunterTitles, savedHunterXpRewards, refreshGate, saveError]);

  if (readError) return (
    <main className="mx-auto max-w-md p-6" role="alert">
      <h1 className="font-semibold">Saved progress couldn’t be opened</h1>
      <p className="my-3 text-sm">Your original data is still on this device. Check that device storage is available and retry.</p>
      <button className="gym-pill" onClick={load}>Retry loading progress</button>
    </main>
  );
  return <AppCtx.Provider value={value}>
    {saveError === "changed" && <p role="alert" className="p-3 text-sm">Saved progress changed in another window. Recent edits here are unsaved. Reopen QuestFit to load the saved progress.</p>}
    {saveError === "storage" && <div role="alert" className="p-3 text-sm">
      Recent changes couldn’t be saved. Keep QuestFit open and check available storage.{" "}
      <button className="underline" onClick={() => setRetrySave(count => count + 1)}>Retry saving</button>
    </div>}
    {children}
  </AppCtx.Provider>;
}

export function useApp() {
  const ctx = useContext(AppCtx);
  if (!ctx) throw new Error("useApp outside provider");
  return ctx;
}

/** Re-exported helper — handy for components rendering targets. */
export { parseTarget };
