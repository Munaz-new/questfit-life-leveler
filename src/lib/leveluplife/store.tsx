import { exerciseById } from "./exercises/library";
import { legacyJournalEntries, type JournalEntry } from "./journal";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type {
  ActiveSessionState,
  AppState,
  Checkin,
  GymSchedule,
  Quest,
  SkillState,
  Stats,
  SetPerformance,
  SummaryState,
  UserProfile,
  WorkoutRoutine,
} from "./types";
import { defaultQuestsFor, defaultSkills, defaultStats } from "./data";
import type { Session } from "./engine/builder";
import { estimateCalories, parseTarget, xpForMove } from "./engine/xp";
import { generateDay, recalibrateDay } from "./day/engine";
import { buildHistory } from "./day/history";
import type { AdaptiveInput, DailyMission, DailyPlan, DayRecord } from "./day/types";

const STORAGE_KEY = "leveluplife.v1";

const initialState: AppState = {
  onboarded: false,
  profile: null,
  level: 1,
  xp: 0,
  streak: 0,
  quests: [],
  stats: defaultStats(),
  skills: defaultSkills(),
  checkin: null,
  sittingHoursToday: 0,
  lastSessionDate: null,
  lastMoves: [],
  activeSession: null,
  lastSummary: null,
  workoutHistory: [],
  routines: [],
  favoriteExerciseIds: [],
  gymSchedule: { mode: "fixed", week: Array<string>(7).fill(""), rotation: [] },
  journalNotes: {},
  adaptiveBoost: 0,
  recentCompletion: [],
  dailyPlan: null,
  adaptiveInput: null,
  dayRecords: [],
};

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysBetween(from: string | null, to: string): number {
  if (!from) return 99;
  const a = new Date(from + "T00:00:00").getTime();
  const b = new Date(to + "T00:00:00").getTime();
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

function xpCurve(level: number) {
  return 100 + level * 50;
}

function flattenSession(s: Session): string[] {
  return [...s.warmup, ...s.main, ...s.cooldown].map((m) => m.id);
}

function restoreActiveSession(active: ActiveSessionState | null | undefined): ActiveSessionState | null {
  if (!active) return null;
  const available = (id: string) => Boolean(exerciseById(id));
  if (active.order.every(available)) return active;
  const order = active.order.filter(available);
  const cursor = active.order.slice(0, active.cursor).filter(available).length;
  if (cursor >= order.length) return null;
  const currentAvailable = available(active.order[active.cursor]);
  const session = { ...active.session };
  for (const phase of ["warmup", "main", "cooldown"] as const) {
    session[phase] = session[phase].filter(move => available(move.id));
  }
  return { ...active, session, order, cursor,
    currentSet: currentAvailable ? active.currentSet : 1,
    inRest: currentAvailable && active.inRest };
}

function addXp(xp: number, level: number, gain: number): { xp: number; level: number } {
  let x = xp + gain;
  let l = level;
  let cap = xpCurve(l);
  while (x >= cap) {
    x -= cap;
    l += 1;
    cap = xpCurve(l);
  }
  return { xp: x, level: l };
}

/** RPG payout for a finished mission: XP, one stat point, optional skill XP. */
function rewardFor(
  s: AppState,
  mission: DailyMission,
): Pick<AppState, "xp" | "level" | "stats" | "skills"> {
  const { xp, level } = addXp(s.xp, s.level, mission.xp);
  const stats: Stats = { ...s.stats, [mission.stat]: (s.stats[mission.stat] ?? 0) + 1 };
  const skills: SkillState[] = mission.skillId
    ? s.skills.map((sk) => {
        if (sk.id !== mission.skillId) return sk;
        const nextXp = sk.xp + Math.round(mission.xp / 2);
        const cap = 50 + sk.level * 25;
        return nextXp >= cap
          ? { ...sk, level: sk.level + 1, xp: nextXp - cap }
          : { ...sk, xp: nextXp };
      })
    : s.skills;
  return { xp, level, stats, skills };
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
  setCheckin: (c: Checkin) => void;
  logSitting: (h: number) => void;
  /** Daily check-in → generates today's adaptive plan. */
  submitDailyReport: (input: Omit<AdaptiveInput, "date">) => void;
  /** Re-run the engine for the still-open missions only. */
  recalibrateToday: (input?: Omit<AdaptiveInput, "date">) => void;
  completeMission: (id: string) => void;
  logWater: () => void;
  startMission: (s: Session, opts?: { forceProtocol?: string }) => void;
  clearActiveSession: () => void;
  completeCurrentMove: (performance?: SetPerformance) => void;
  skipCurrentMove: () => void;
  bumpSet: (performance?: SetPerformance) => void;
  enterRest: () => void;
  exitRest: () => void;
  finishMission: () => SummaryState;
  daysSinceLastWorkout: number;
  saveRoutine: (routine: WorkoutRoutine) => void;
  deleteRoutine: (id: string) => void;
  toggleFavoriteExercise: (id: string) => void;
  setGymSchedule: (schedule: GymSchedule) => void;
  setMuscleTarget: (muscle: string, sets: number) => void;
  saveJournalEntry: (entry: JournalEntry) => void;
  deleteJournalEntry: (id: string) => void;
  setAppearance: (appearance: NonNullable<AppState["appearance"]>) => void;
  resetAll: () => void;
  xpForNextLevel: number;
  progressPct: number;
}

const AppCtx = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(initialState);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AppState>;
        setState({
          ...initialState,
          ...parsed,
          activeSession: restoreActiveSession(parsed.activeSession),
          favoriteExerciseIds: (parsed.favoriteExerciseIds ?? []).filter(id => exerciseById(id)),
          routines: (parsed.routines ?? []).map(routine => ({
            ...routine, exercises: routine.exercises.filter(move => exerciseById(move.id)),
          })),
          workoutHistory: parsed.workoutHistory ?? (parsed.lastSummary ? [parsed.lastSummary] : []),
        });
      }
    } catch {}
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }, [state, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    const t = today();
    if (state.checkin && state.checkin.date !== t) {
      setState((s) => ({ ...s, checkin: null, sittingHoursToday: 0 }));
    }
  }, [hydrated, state.checkin]);

  // Day rollover: archive yesterday's plan into history, then clear it.
  useEffect(() => {
    if (!hydrated) return;
    const t = today();
    if (state.dailyPlan && state.dailyPlan.date !== t) {
      setState((s) => {
        if (!s.dailyPlan || s.dailyPlan.date === t) return s;
        const records = [...s.dayRecords.filter((r) => r.date !== s.dailyPlan!.date), recordFor(s.dailyPlan)].slice(-14);
        return { ...s, dayRecords: records, dailyPlan: null, adaptiveInput: null };
      });
    }
  }, [hydrated, state.dailyPlan]);

  const value = useMemo<Ctx>(() => {
    const xpForNextLevel = xpCurve(state.level);
    const daysSinceLastWorkout = daysBetween(state.lastSessionDate, today());
    return {
      hydrated,
      state,
      xpForNextLevel,
      progressPct: Math.min(100, Math.round((state.xp / xpForNextLevel) * 100)),
      daysSinceLastWorkout,
      setProfile: (p) => {
        // Seed the demonstration gender preference from onboarding.
        if (typeof window !== "undefined") {
          window.localStorage.setItem("leveluplife.demoGender", p.gender);
          window.dispatchEvent(new CustomEvent("leveluplife:demoGender", { detail: p.gender }));
        }
        setState((s) => ({
          ...s,
          profile: p,
          onboarded: true,
          quests: s.quests.length ? s.quests : defaultQuestsFor(p),
          streak: s.streak || 1,
        }));
      },
      setMotivation: (m) =>
        setState((s) => (s.profile ? { ...s, profile: { ...s.profile, motivation: m } } : s)),
      setDemoGenderDefault: (g) => {
        if (typeof window !== "undefined") {
          window.localStorage.setItem("leveluplife.demoGender", g);
          window.dispatchEvent(new CustomEvent("leveluplife:demoGender", { detail: g }));
        }
        setState((s) => (s.profile ? { ...s, profile: { ...s.profile, gender: g } } : s));
      },
      completeQuest: (id) =>
        setState((s) => {
          const q = s.quests.find((x) => x.id === id);
          if (!q || q.done) return s;
          const newQuests: Quest[] = s.quests.map((x) =>
            x.id === id ? { ...x, done: true } : x,
          );
          let xp = s.xp + q.xp;
          let level = s.level;
          let cap = xpCurve(level);
          while (xp >= cap) {
            xp -= cap;
            level += 1;
            cap = xpCurve(level);
          }
          return { ...s, quests: newQuests, xp, level };
        }),
      setCheckin: (c) => setState((s) => ({ ...s, checkin: { ...c, date: today() } })),
      submitDailyReport: (partial) =>
        setState((s) => {
          if (!s.profile) return s;
          const input: AdaptiveInput = { ...partial, date: today() };
          const history = buildHistory(s, daysBetween(s.lastSessionDate, today()));
          return { ...s, adaptiveInput: input, dailyPlan: generateDay(s.profile, input, history) };
        }),
      recalibrateToday: (partial) =>
        setState((s) => {
          if (!s.profile) return s;
          const base = partial ?? s.adaptiveInput;
          if (!base) return s;
          const input: AdaptiveInput = { ...base, date: today() };
          const history = buildHistory(s, daysBetween(s.lastSessionDate, today()));
          const plan = s.dailyPlan
            ? recalibrateDay(s.profile, s.dailyPlan, input, history)
            : generateDay(s.profile, input, history);
          return { ...s, adaptiveInput: input, dailyPlan: plan };
        }),
      completeMission: (id) =>
        setState((s) => {
          const plan = s.dailyPlan;
          const mission = plan?.missions.find((m) => m.id === id);
          if (!plan || !mission || mission.done) return s;
          const missions = plan.missions.map((m) => (m.id === id ? { ...m, done: true } : m));
          return { ...s, dailyPlan: { ...plan, missions }, ...rewardFor(s, mission) };
        }),
      logWater: () =>
        setState((s) => {
          const plan = s.dailyPlan;
          const mission = plan?.missions.find((m) => m.kind === "hydration");
          if (!plan || !mission || mission.done) return s;
          const target = mission.target ?? 6;
          const progress = Math.min(target, (mission.progress ?? 0) + 1);
          const done = progress >= target;
          const missions = plan.missions.map((m) =>
            m.id === mission.id ? { ...m, progress, done } : m,
          );
          const next = { ...s, dailyPlan: { ...plan, missions } };
          return done ? { ...next, ...rewardFor(s, mission) } : next;
        }),
      logSitting: (h) =>
        setState((s) => ({ ...s, sittingHoursToday: Math.max(0, Math.min(16, h)) })),
      startMission: (session, opts) =>
        setState((s) => {
          const order = flattenSession(session);
          const active: ActiveSessionState = {
            startedAt: Date.now(),
            order,
            cursor: 0,
            currentSet: 1,
            inRest: false,
            completed: [],
            skipped: [],
            forceProtocol: opts?.forceProtocol,
            session,
          };
          return { ...s, activeSession: active };
        }),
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
          return { ...s, activeSession: { ...a, loggedSets, currentSet: a.currentSet + 1 } };
        }),
      completeCurrentMove: (performance) =>
        setState((s) => {
          const a = s.activeSession;
          if (!a || a.inRest) return s;
          const id = a.order[a.cursor];
          if (a.completed.includes(id)) return s;
          const loggedSets = [...(a.loggedSets ?? []), { exerciseId: id, ...performance }];
          return { ...s, activeSession: { ...a, loggedSets, completed: [...a.completed, id], currentSet: 1 } };
        }),
      skipCurrentMove: () =>
        setState((s) => {
          if (!s.activeSession) return s;
          const a = s.activeSession;
          const id = a.order[a.cursor];
          return { ...s, activeSession: { ...a, skipped: [...a.skipped, id], currentSet: 1 } };
        }),
      finishMission: () => {
        // Compute summary against the latest state, then commit it.
        let summary!: SummaryState;
        setState((s) => {
          const a = s.activeSession;
          if (!a) return s;
          const allMoves = [...a.session.warmup, ...a.session.main, ...a.session.cooldown];
          const completedSet = new Set(a.completed);
          const completedMoves = allMoves.filter((m) => completedSet.has(m.id));
          const completionPct = allMoves.length ? completedMoves.length / allMoves.length : 0;
          const partial = completionPct < 0.7;
          // XP: full for completed; 25% consolation if partial overall (still only on completed moves).
          let xpEarned = completedMoves.reduce((sum, m) => sum + xpForMove(m), 0);
          if (partial) xpEarned = Math.round(xpEarned * 0.5);
          const durationSec = Math.round((Date.now() - a.startedAt) / 1000);
          const patternHits: Record<string, number> = {};
          for (const m of completedMoves) patternHits[m.pattern] = (patternHits[m.pattern] ?? 0) + 1;

          summary = {
            date: today(),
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

          // Level up using earned XP.
          let xp = s.xp + xpEarned;
          let level = s.level;
          let cap = xpCurve(level);
          while (xp >= cap) {
            xp -= cap;
            level += 1;
            cap = xpCurve(level);
          }

          // Streak — only count as workout day if ≥70% completion.
          const t = today();
          let streak = s.streak;
          let lastSessionDate = s.lastSessionDate;
          if (!partial) {
            const gap = daysBetween(s.lastSessionDate, t);
            streak = s.lastSessionDate === t ? s.streak : s.streak + (gap <= 1 ? 1 : 0);
            streak = Math.max(1, streak);
            lastSessionDate = t;
          }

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

          // The Your Day workout mission is credited by the player itself.
          // XP already came from the session, so only the stat/skill lands here.
          const workoutMission = s.dailyPlan?.missions.find((m) => m.kind === "workout");
          const creditWorkout = Boolean(s.dailyPlan && workoutMission && !workoutMission.done && !partial);
          const stats: Stats = creditWorkout && workoutMission
            ? { ...s.stats, [workoutMission.stat]: (s.stats[workoutMission.stat] ?? 0) + 1 }
            : s.stats;
          const dailyPlan: DailyPlan | null =
            creditWorkout && s.dailyPlan
              ? {
                  ...s.dailyPlan,
                  missions: s.dailyPlan.missions.map((m) =>
                    m.kind === "workout" ? { ...m, done: true } : m,
                  ),
                }
              : s.dailyPlan;

          return {
            ...s,
            xp,
            level,
            streak,
            lastSessionDate,
            lastMoves: a.order,
            quests,
            stats,
            dailyPlan,
            adaptiveBoost: boost,
            recentCompletion: recent,
            activeSession: null,
            lastSummary: summary,
            workoutHistory: [summary, ...s.workoutHistory],
          };
        });
        return summary;
      },
      saveRoutine: (routine) =>
        setState((s) => ({
          ...s,
          routines: s.routines.some(({ id }) => id === routine.id)
            ? s.routines.map((saved) => (saved.id === routine.id ? routine : saved))
            : [...s.routines, routine],
        })),
      deleteRoutine: (id) =>
        setState((s) => ({
          ...s,
          routines: s.routines.filter((routine) => routine.id !== id),
          gymSchedule: {
            ...s.gymSchedule,
            week: s.gymSchedule.week.map((value) => (value === id ? "" : value)),
            rotation: s.gymSchedule.rotation.filter((value) => value !== id),
          },
        })),
      toggleFavoriteExercise: (id) =>
        setState((s) => ({
          ...s,
          favoriteExerciseIds: s.favoriteExerciseIds.includes(id)
            ? s.favoriteExerciseIds.filter((favorite) => favorite !== id)
            : [...s.favoriteExerciseIds, id],
        })),
      setGymSchedule: (gymSchedule) => setState((s) => ({ ...s, gymSchedule })),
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
          localStorage.removeItem(STORAGE_KEY);
        } catch {}
        setState(initialState);
      },
    };
  }, [state, hydrated]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const ctx = useContext(AppCtx);
  if (!ctx) throw new Error("useApp outside provider");
  return ctx;
}

/** Re-exported helper — handy for components rendering targets. */
export { parseTarget };
