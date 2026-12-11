import { differenceInCalendarDays, parseISO } from "date-fns";
import { buildSession, type Session } from "./engine/builder";
import { PROTOCOLS, type Protocol, type ProtocolId } from "./engine/protocols";
import { selectProtocol, type ProtocolPlan } from "./engine/selector";
import { sessionForRoutine } from "./engine/routineSession";
import { parseTarget } from "./engine/xp";
import { exerciseById } from "./exercises/library";
import type { MuscleGroup } from "./exercises/types";
import type { ProgressionWorkout } from "./progression";
import { scheduledRoutineId } from "./scheduledRoutine";
import type { AppState, Checkin, SummaryState, TrainingPreferences } from "./types";
import { validWorkoutDay, type getWorkoutActivity } from "./workoutActivity";

type Activity = ReturnType<typeof getWorkoutActivity>;
export type MuscleTraining = { muscle: MuscleGroup; lastDate: string; daysAgo: number; loggedSets: number; primary: boolean };
export type WorkoutRecommendation = {
  id: string;
  name: string;
  reason: string;
  session: Session;
  durationMin: number;
  exerciseCount: number;
  muscles: MuscleGroup[];
  progressionTip?: string;
};

export function trainingPreferences(state: AppState, today: string): TrainingPreferences {
  const goal = state.profile?.primaryGoal;
  const focus = goal === "build_strength" ? "strength" : goal === "improve_endurance" || goal === "lose_fat"
    ? "endurance" : goal === "improve_mobility" ? "mobility" : "balanced";
  const reportedTime = state.adaptiveInput?.date === today ? state.adaptiveInput.timeMin :
    state.checkin?.date === today ? state.checkin.timeMin : undefined;
  const saved = state.trainingPreferences;
  return { durationMin: saved?.updatedOn === today ? saved.durationMin : reportedTime ?? saved?.durationMin ?? 20,
    focus: saved?.focus ?? focus, updatedOn: saved?.updatedOn };
}

/** Recorded muscle exposure, not a physiological recovery measurement. */
export function recentMuscleTraining(state: Pick<AppState, "workoutHistory">,
  studio: ProgressionWorkout[], today: string): MuscleTraining[] {
  const byMuscle = new Map<MuscleGroup, MuscleTraining>();
  const add = (date: string, exercises: { id: string; sets: number }[]) => {
    const daysAgo = differenceInCalendarDays(parseISO(today), parseISO(date.slice(0, 10)));
    if (!Number.isFinite(daysAgo) || daysAgo < 0 || daysAgo > 28) return;
    for (const { id, sets } of exercises) {
      const exercise = exerciseById(id);
      if (!exercise) continue;
      for (const [muscle, primary] of [
        ...exercise.primaryMuscles.map(muscle => [muscle, true] as const),
        ...exercise.secondaryMuscles.map(muscle => [muscle, false] as const),
      ]) {
        const current = byMuscle.get(muscle);
        if (!current || daysAgo < current.daysAgo) byMuscle.set(muscle, { muscle, lastDate: date.slice(0, 10), daysAgo, loggedSets: sets, primary });
        else if (daysAgo === current.daysAgo) byMuscle.set(muscle, { ...current, loggedSets: current.loggedSets + sets, primary: current.primary || primary });
      }
    }
  };
  for (const session of state.workoutHistory) {
    if (session.partial) continue;
    const sets = session.loggedSets?.filter(set => set.kind !== "Warm-up") ?? [];
    const counts = new Map<string, number>();
    for (const set of sets) counts.set(set.exerciseId, (counts.get(set.exerciseId) ?? 0) + 1);
    if (counts.size) add(session.date, [...counts].map(([id, count]) => ({ id, sets: count })));
  }
  for (const session of studio) add(session.date, session.exercises.flatMap(exercise => exercise.id ? [{ id: exercise.id, sets: 0 }] : []));
  return [...byMuscle.values()].sort((a, b) => a.daysAgo - b.daysAgo || b.loggedSets - a.loggedSets);
}

function estimateMinutes(session: Session) {
  const seconds = [...session.warmup, ...session.main, ...session.cooldown].reduce((sum, move) => {
    const target = parseTarget(move.reps);
    const sets = target.kind === "reps" ? target.sets : target.sets ?? 1;
    const work = target.kind === "time" ? target.seconds * sets :
      Math.min(90, Math.max(24, (parseInt(target.perSet, 10) || 10) * 3)) * sets;
    return sum + work + Math.max(0, sets - 1) * move.rest + 15;
  }, 0);
  return Math.max(1, Math.ceil(seconds / 60));
}

function decorate(session: Session, reason: string, history: SummaryState[]): WorkoutRecommendation {
  const moves = [...session.warmup, ...session.main, ...session.cooldown];
  return {
    id: session.protocolId,
    name: session.protocolName,
    reason,
    session,
    durationMin: session.durationMin,
    exerciseCount: moves.length,
    muscles: [...new Set(session.main.flatMap(move => exerciseById(move.id)?.primaryMuscles ?? []))].slice(0, 4),
    progressionTip: session.main.map(move => progressionSuggestion(move.id, move.reps, history)).find(Boolean),
  };
}

/** Suggestions never change logged targets or loads automatically. */
export function progressionSuggestion(exerciseId: string, target: string, history: SummaryState[]): string | undefined {
  const parsed = parseTarget(target);
  if (parsed.kind !== "reps") return;
  const targetReps = parseInt(parsed.perSet, 10);
  if (!Number.isFinite(targetReps) || targetReps < 1) return;
  const sessions = history.filter(session => !session.partial).flatMap(session => {
    const sets = (session.loggedSets ?? []).filter(set => set.exerciseId === exerciseId && set.kind !== "Warm-up" &&
      Number.isInteger(set.reps) && Number(set.reps) > 0);
    return sets.length ? [sets] : [];
  });
  if (!sessions.length) return;
  const latest = sessions[0];
  const name = exerciseById(exerciseId)?.name ?? "this exercise";
  if (latest.some(set => Number(set.reps) < targetReps || (set.rpe ?? 0) >= 8))
    return `${name}: repeat a comfortable load and controlled reps before increasing difficulty.`;
  if (sessions.length >= 2 && sessions.slice(0, 2).every(sets => sets.every(set =>
    Number(set.reps) >= targetReps && set.rpe !== undefined && set.rpe <= 7)))
    return `${name}: you met the target twice at recorded moderate effort. Consider one extra rep per set; keep the load the same.`;
  return `${name}: repeat the logged target. Record effort before considering a harder variation or more load.`;
}

export function hasLowTrainingReadiness(state: AppState, today: string) {
  const report = state.adaptiveInput?.date === today ? state.adaptiveInput : null;
  const checkin = state.checkin?.date === today ? state.checkin : null;
  return Boolean(report && (report.physical === "sore" || report.physical === "recovering" ||
    report.energy === "low" || report.energy === "exhausted")) ||
    Boolean(checkin && (checkin.sore || checkin.energy === "low"));
}

export function recommendWorkouts(state: AppState, activity: Activity, studio: ProgressionWorkout[], today: string): WorkoutRecommendation[] {
  if (!state.profile) return [];
  const preferences = trainingPreferences(state, today);
  const recordedDays = new Set([
    ...state.workoutHistory.filter(row => !row.partial && row.completedMoves > 0).map(row => row.date),
    ...studio.map(row => row.date),
  ].filter(date => validWorkoutDay(date) && date <= today));
  const lastWorkout = [...recordedDays].sort().at(-1);
  const daysSinceLastWorkout = lastWorkout ? differenceInCalendarDays(activity.today, parseISO(lastWorkout)) : 0;
  const exposure = recentMuscleTraining(state, studio, today);
  const recent = new Set(exposure.filter(item => item.primary && item.daysAgo <= 1).map(item => item.muscle));
  const recentIds = new Set(state.lastMoves);
  const currentCheckin = state.checkin?.date === today ? state.checkin : null;
  const restDay = activity.days.some(day => day.isToday && day.schedule === "rest");
  const activeDays = [...recordedDays].filter(date => differenceInCalendarDays(activity.today, parseISO(date)) < 7).length;
  const lowReadiness = hasLowTrainingReadiness(state, today);
  const gentle = restDay || lowReadiness || activeDays >= 5 || recent.size >= 7 ||
    daysSinceLastWorkout >= 3;
  const checkin: Checkin = currentCheckin ?? { date: today, energy: "med", timeMin: preferences.durationMin,
    sore: lowReadiness, stress: "med" };
  const signals = { sittingHoursToday: state.sittingHoursToday, daysSinceLastWorkout, streak: activity.streak };
  const profile = currentCheckin ? state.profile : { ...state.profile, energy: 3, stress: 3 };
  const selected = selectProtocol(profile, { ...checkin, timeMin: preferences.durationMin }, signals);
  const recommendations: WorkoutRecommendation[] = [];
  const addProtocol = (protocol: Protocol, reason: string) => {
    const key = protocol.name === "Endurance Mix" ? "endurance_mix" : protocol.id;
    if (recommendations.some(item => item.id === key)) return;
    const plan: ProtocolPlan = { ...selected, protocol: { ...protocol, mainMin: Math.min(protocol.mainMin, Math.max(3, preferences.durationMin - 2)) },
      level: gentle ? "beginner" : profile.level, timeMin: preferences.durationMin, reason, recoveryMission: gentle };
    let session = buildSession(profile, plan, [...recentIds], true);
    let explanation = reason;
    if (!gentle && recent.size && protocol.intensity !== "low") {
      const fresh = session.main.filter(move => !(exerciseById(move.id)?.primaryMuscles.some(muscle => recent.has(muscle))));
      if (!fresh.length) return;
      if (fresh.length < session.main.length) explanation += " Recently logged primary muscle groups were left out.";
      session = { ...session, main: fresh };
    }
    if (preferences.durationMin <= 10) session = { ...session, warmup: session.warmup.slice(0, 1),
      main: session.main.slice(0, preferences.durationMin === 5 ? 2 : 3).map(move => {
        const target = parseTarget(move.reps);
        const cap = preferences.durationMin === 5 ? 1 : 2;
        return target.kind === "reps" && target.sets > cap ? { ...move, reps: `${cap} × ${target.perSet}` } : move;
      }), cooldown: session.cooldown.slice(0, 1) };
    while (estimateMinutes(session) > preferences.durationMin && session.main.length > 1)
      session = { ...session, main: session.main.slice(0, -1) };
    while (estimateMinutes(session) > preferences.durationMin && session.cooldown.length)
      session = { ...session, cooldown: session.cooldown.slice(0, -1) };
    while (estimateMinutes(session) > preferences.durationMin && session.warmup.length)
      session = { ...session, warmup: session.warmup.slice(0, -1) };
    session = { ...session, protocolId: key, durationMin: estimateMinutes(session) };
    recommendations.push(decorate(session, explanation, state.workoutHistory));
  };
  const scheduledId = !restDay ? scheduledRoutineId(state, activity.today) : undefined;
  const scheduled = state.routines.find(routine => routine.id === scheduledId);
  const scheduledSession = scheduled && sessionForRoutine(scheduled);
  if (gentle) {
    const reason = restDay ? "Your plan marks today as a rest day. This optional mobility session keeps load light." :
      lowReadiness ? "Today’s recorded readiness points to a lighter session. This is a training suggestion, not a recovery measurement." :
        daysSinceLastWorkout >= 3 ? "After time away from recorded workouts, start with a short return session." :
          "Recent training was frequent or involved several muscle groups. A lighter option is suggested.";
    addProtocol(daysSinceLastWorkout >= 3 && !restDay && !lowReadiness
      ? PROTOCOLS.recovery_restart : PROTOCOLS.mobility_only, reason);
  } else if (scheduledSession) {
    recommendations.push(decorate(scheduledSession, `Scheduled workout for today${scheduledSession.durationMin > preferences.durationMin ? `; it exceeds your ${preferences.durationMin}-minute preference` : ""}.`, state.workoutHistory));
  } else if (state.dailyPlan?.date === today && state.dailyPlan.protocolId && Object.hasOwn(PROTOCOLS, state.dailyPlan.protocolId) &&
    (!state.trainingPreferences || preferences.focus === "balanced")) {
    addProtocol(PROTOCOLS[state.dailyPlan.protocolId], state.dailyPlan.whyThisPlan?.[0] ?? "From today’s coaching plan.");
  } else if (preferences.focus === "mobility") {
    addProtocol(PROTOCOLS.mobility_only, "Matches your mobility preference and available time.");
  } else if (preferences.focus === "endurance") {
    addProtocol({ ...PROTOCOLS.full_body, name: "Endurance Mix", ratio: { cardio: 3, core: 1, mobility: 1 }, intensity: "moderate" }, "Matches your endurance goal using your available equipment.");
  } else if (preferences.focus === "strength" && profile.level !== "beginner" && preferences.durationMin >= 20 &&
    state.workoutHistory.filter(row => !row.partial).length >= 2) {
    addProtocol(PROTOCOLS.strength_focus, "Matches your strength goal and experience level.");
  } else {
    addProtocol(selected.protocol.intensity === "high" && (profile.level === "beginner" || preferences.durationMin < 20)
      ? PROTOCOLS.full_body : selected.protocol,
      currentCheckin ? selected.reason : "Balanced for your goals, equipment and available time; no readiness check-in was recorded today.");
  }
  addProtocol(PROTOCOLS.mobility_only, recommendations.length ? "A lower-load alternative you can choose today." :
    "Recently logged muscle groups would repeat, so a lower-load option is suggested.");
  if (gentle) {
    addProtocol(PROTOCOLS.posture_reset, "An optional short posture and mobility session.");
    addProtocol(PROTOCOLS.low_energy_flow, "Another gentle option without increasing training load.");
  }
  if (!restDay && !lowReadiness && activeDays < 5) {
    addProtocol(PROTOCOLS.full_body, "A balanced alternative using your available equipment.");
    addProtocol({ ...PROTOCOLS.full_body, name: "Endurance Mix", ratio: { cardio: 3, core: 1, mobility: 1 }, intensity: "moderate" }, "A cardio-focused alternative.");
    const saved = state.routines.find(routine => routine.id !== scheduledId);
    const session = saved && sessionForRoutine(saved);
    if (session) recommendations.push(decorate(session, "A routine you saved. You can choose it instead.", state.workoutHistory));
  }
  return recommendations.filter(item => item.session.main.length > 0).slice(0, 4);
}
