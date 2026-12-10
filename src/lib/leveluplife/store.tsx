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
  GymSchedule,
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
import { awardHunterXp, isXpAmount, playerXpRequirement, studioXpAmount, workoutXpAllowance, workoutXpRemaining } from "./hunterXp";
import { generateDay, recalibrateDay } from "./day/engine";
import { buildHistory } from "./day/history";
import {
  creditMissionProgress, creditProgress, creditSleepProgress, creditWorkoutProgress, habitReward,
  questHabits, restoreProgressionClaims, type ProgressionWorkout,
} from "./progression";
import { scheduledRoutineId } from "./scheduledRoutine";
import { getWorkoutActivity, workoutDateKey, workoutScheduleHistory } from "./workoutActivity";
import type { AdaptiveInput, DailyMission, DailyPlan, DayRecord } from "./day/types";

const STORAGE_KEY = "leveluplife.v1";

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function flattenSession(s: Session): string[] {
  return [...s.warmup, ...s.main, ...s.cooldown].map((m) => m.id);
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

function restoreActiveSession(active: ActiveSessionState | null | undefined): ActiveSessionState | null {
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
  startMission: (s: Session, opts?: { forceProtocol?: string }) => void;
  clearActiveSession: () => void;
  completeCurrentMove: (performance?: SetPerformance) => void;
  skipCurrentMove: () => void;
  bumpSet: (performance?: SetPerformance) => void;
  enterRest: () => void;
  exitRest: () => void;
  finishMission: () => void;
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
        const restored = restoreProgressionClaims({
          ...stored, activeSession: restoreActiveSession(stored.activeSession),
        });
        lastSavedState.current = restored;
        setState(restored);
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
    return {
      hydrated,
      state,
      workoutXpUncertain: workoutXpAllowance(state, workoutDateKey(workoutActivity.today)).uncertain,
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
      logSitting: (h) =>
        setState((s) => ({ ...s, sittingHoursToday: Math.max(0, Math.min(16, h)) })),
      startMission: (session, opts) => {
        const activityId = `workout:${crypto.randomUUID()}`;
        const startedAt = Date.now();
        setState((s) => {
          if (s.activeSession) return s;
          const order = flattenSession(session);
          const active: ActiveSessionState = {
            activityId,
            startedAt,
            order,
            cursor: 0,
            currentSet: 1,
            inRest: false,
            completed: [],
            completedPositions: [],
            workingPositions: [],
            skipped: [],
            forceProtocol: opts?.forceProtocol,
            session,
          };
          return { ...s, activeSession: active };
        });
      },
      clearActiveSession: () => setState((s) => ({ ...s, activeSession: null })),
      enterRest: () =>
        setState((s) =>
          s.activeSession ? { ...s, activeSession: { ...s.activeSession, inRest: true } } : s,
        ),
      exitRest: () =>
        setState((s) => {
          if (!s.activeSession) return s;
          const a = s.activeSession;
          return {
            ...s,
            activeSession: {
              ...a,
              inRest: false,
              cursor: Math.min(a.order.length - 1, a.cursor + 1),
              currentSet: 1,
            },
          };
        }),
      bumpSet: (performance) =>
        setState((s) => {
          const a = s.activeSession;
          if (!a || a.inRest) return s;
          const loggedSets = [...(a.loggedSets ?? []), { exerciseId: a.order[a.cursor], ...performance }];
          const workingPositions = trackWorkingSet(a, performance);
          return { ...s, activeSession: {
            ...a, loggedSets, workingPositions, currentSet: a.currentSet + 1,
          } };
        }),
      completeCurrentMove: (performance) =>
        setState((s) => {
          const a = s.activeSession;
          if (!a || a.inRest) return s;
          const id = a.order[a.cursor];
          const positions = completedPositions(a);
          if (positions.includes(a.cursor)) return s;
          const loggedSets = [...(a.loggedSets ?? []), { exerciseId: id, ...performance }];
          return { ...s, activeSession: {
            ...a, loggedSets, completed: [...a.completed, id],
            workingPositions: trackWorkingSet(a, performance),
            completedPositions: [...positions, a.cursor], currentSet: 1,
          } };
        }),
      skipCurrentMove: () =>
        setState((s) => {
          if (!s.activeSession) return s;
          const a = s.activeSession;
          const id = a.order[a.cursor];
          return { ...s, activeSession: { ...a, skipped: [...a.skipped, id], currentSet: 1 } };
        }),
      finishMission: () => {
        const finishedAt = new Date();
        const date = workoutDateKey(finishedAt);
        const planDate = finishedAt.toISOString().slice(0, 10);
        setState((s) => {
          const a = s.activeSession;
          if (!a) return s;
          const activityId = a.activityId ?? `workout:legacy:${a.startedAt}:${a.session.id}`;
          if (s.workoutHistory.some((workout) => workout.activityId === activityId) ||
              Object.hasOwn(s.hunterXpRewards ?? {}, activityId)) {
            return { ...s, activeSession: null };
          }
          const allMoves = [...a.session.warmup, ...a.session.main, ...a.session.cooldown];
          const completedSet = new Set(completedPositions(a));
          const completedMoves = allMoves.filter((_, index) => completedSet.has(index));
          const completionPct = allMoves.length ? completedMoves.length / allMoves.length : 0;
          const partial = completionPct < 0.7;
          // XP: full for completed; 50% consolation if partial overall (still only on completed moves).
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

          // Quests: only credit the daily workout quest on full sessions.
          const quests = !partial
            ? s.quests.map((q) => (q.id === "workout" ? { ...q, done: true } : q))
            : s.quests;

          // Adaptive boost.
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

          return {
            ...credited,
            lastMoves: a.order,
            quests,
            dailyPlan,
            adaptiveBoost: boost,
            recentCompletion: recent,
            activeSession: null,
            lastSummary: summary,
            workoutHistory: [summary, ...s.workoutHistory],
          };
        });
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
  }, [state, hydrated, workoutActivity, syncStudioWorkouts]);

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
