import assert from "node:assert/strict";
import { mock } from "node:test";
import { createServer } from "vite";
import { addDays, format } from "date-fns";

const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } });
try {
  const { recommendWorkouts, recentMuscleTraining, progressionSuggestion, trainingPreferences } =
    await server.ssrLoadModule("/src/lib/leveluplife/workoutRecommendation.ts");
  const { getWorkoutActivity } = await server.ssrLoadModule("/src/lib/leveluplife/workoutActivity.ts");
  const { exerciseById } = await server.ssrLoadModule("/src/lib/leveluplife/exercises/library.ts");
  // The Full Body fixture models daytime. The live selector chooses recovery after 10 PM.
  mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 9, 12).getTime() });
  const today = format(new Date(), "yyyy-MM-dd");
  const yesterday = format(addDays(new Date(), -1), "yyyy-MM-dd");
  const profile = { displayName: "Tester", lifestyle: "office", level: "beginner", equipment: ["none"],
    goals: ["consistency"], primaryGoal: "general_fitness", energy: 3, stress: 3 };
  const base = { profile, trainingPreferences: { durationMin: 5, focus: "balanced" },
    workoutHistory: [], routines: [], lastMoves: [], gymSchedule: { mode: "fixed", week: Array(7).fill(""), rotation: [] },
    checkin: null, adaptiveInput: null, dailyPlan: null, sittingHoursToday: 0 };
  const recommend = (state, studio = []) => recommendWorkouts(state, getWorkoutActivity(state, today), studio, today);

  const beginner = recommend(base);
  assert.equal(beginner[0].name, "Full Body");
  assert.ok(beginner[0].session.main.length <= 2);
  assert.ok(beginner[0].durationMin <= 5);
  assert.ok(beginner[0].session.main.every(move => move.level === "beginner" && move.equipment === "none"));
  assert.ok(beginner.length > 1);
  assert.equal(trainingPreferences({ ...base, checkin: { date: today, timeMin: 10, energy: "med", sore: false, stress: "med" } }, today).durationMin, 10);
  assert.equal(trainingPreferences({ ...base, trainingPreferences: { durationMin: 5, focus: "balanced", updatedOn: today },
    checkin: { date: today, timeMin: 10, energy: "med", sore: false, stress: "med" } }, today).durationMin, 5);
  assert.equal(trainingPreferences({ ...base, adaptiveInput: { date: today, timeMin: 30, energy: "good", physical: "ready" } }, today).durationMin, 30);

  const experienced = recommend({ ...base, profile: { ...profile, level: "advanced", equipment: ["dumbbells"] },
    workoutHistory: [today, yesterday].map(date => ({ date, partial: false, protocolId: "full_body", completedMoves: 4 })),
    trainingPreferences: { durationMin: 20, focus: "strength" } });
  assert.equal(experienced[0].name, "Strength Focus");
  assert.ok(experienced[0].durationMin <= 20);
  assert.ok(experienced[0].session.main.every(move => ["none", "dumbbells"].includes(move.equipment)));
  assert.equal(recommend({ ...base, profile: { ...profile, level: "advanced" },
    trainingPreferences: { durationMin: 20, focus: "strength" } })[0].session.intensity, "moderate");

  const dayIndex = (new Date().getDay() + 6) % 7;
  const restWeek = Array(7).fill(""); restWeek[(dayIndex + 1) % 7] = "saved";
  const rest = recommend({ ...base, gymSchedule: { mode: "fixed", week: restWeek, rotation: [] } });
  assert.equal(rest[0].name, "Mobility Flow");
  assert.ok(rest[0].durationMin <= 5);
  assert.ok(rest.every(item => item.session.intensity === "low"));

  const scheduledWeek = Array(7).fill(""); scheduledWeek[dayIndex] = "saved";
  const scheduled = recommend({ ...base, gymSchedule: { mode: "fixed", week: scheduledWeek, rotation: [] },
    routines: [{ id: "saved", name: "My Plan", exercises: [{ id: "squat-bw", target: "2 × 10", rest: 45 }] }] });
  assert.equal(scheduled[0].name, "My Plan");
  assert.equal(scheduled[0].session.protocolId, "routine-saved");

  const history = [{ date: yesterday, partial: false, protocolId: "full_body", protocolName: "Full Body",
    completedMoves: 1, loggedSets: [{ exerciseId: "push-bw", reps: 10, rpe: 6 }] }];
  const recent = recommend({ ...base, workoutHistory: history, trainingPreferences: { durationMin: 20, focus: "balanced" },
    lastMoves: ["push-bw"] });
  assert.ok(recent[0].session.main.every(move => !exerciseById(move.id)?.primaryMuscles.includes("chest")));
  const studioOnly = recommend(base, [{ date: today, exercises: [{ id: "squat-bw" }] }]);
  assert.doesNotMatch(studioOnly[0].reason, /time away/);
  assert.equal(recommend({ ...base, dailyPlan: { date: today, protocolId: "retired" } })[0].name, beginner[0].name);
  assert.equal(getWorkoutActivity({ ...base, workoutHistory: [
    { date: "", completedMoves: 2 }, { date: today, completedMoves: 1 },
  ] }, today).streak, 1);
  const studioExposure = recentMuscleTraining(base, [{ date: today, exercises: [{ id: "squat-bw" }] }], today);
  assert.ok(studioExposure.some(item => item.muscle === "quads" && item.loggedSets === 0));

  const repeated = [today, yesterday].map(date => ({ date, partial: false,
    loggedSets: [{ exerciseId: "squat-bw", reps: 12, rpe: 6 }] }));
  assert.match(progressionSuggestion("squat-bw", "3 × 12", repeated), /one extra rep/);
  console.log("Beginner, experienced, equipment, limited time, rest day, schedule, sparse history, muscle use and progression checks passed");
} finally { mock.timers.reset(); await server.close(); }
