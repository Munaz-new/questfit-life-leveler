import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, ws: false, watch: null },
});
const load = (path) => server.ssrLoadModule("/src/lib/leveluplife/" + path);

try {
  const [
    { defaultStats, defaultSkills },
    {
      advanceSkill,
      creditMissionProgress,
      creditProgress,
      creditSleepProgress,
      creditWorkoutProgress,
      habitReward,
      restoreProgressionClaims,
      skillXpRequired,
    },
    { readStudioWorkouts, studioStorageKey },
    { GYM_EXERCISES },
    { scheduledRoutineId },
    { getWorkoutActivity, workoutDateKey },
  ] = await Promise.all([
    load("data.ts"),
    load("progression.ts"),
    load("studioProgression.ts"),
    load("exercises/gymmaneCatalog.ts"),
    load("scheduledRoutine.ts"),
    load("workoutActivity.ts"),
  ]);

  const date = workoutDateKey();
  const seed = {
    stats: { ...defaultStats(), strength: 31 },
    skills: defaultSkills(),
    xp: 43,
    level: 3,
  };
  const skill = (state, id) => state.skills.find((item) => item.id === id);
  const discipline = skill(seed, "discipline");
  assert.deepEqual(advanceSkill(discipline, 250), { ...discipline, level: 4, xp: 10 });
  assert.equal(skillXpRequired(4), 150);

  const resistance = { category: "strength_push", pattern: "push" };
  const cardio = { category: "cardio_endurance", pattern: "cardio" };
  const posture = { category: "recovery_posture", pattern: "mobility", area: "thoracic" };
  const lift = {
    id: "workout:lift",
    date,
    label: "Lift",
    exercises: [resistance],
    scheduled: true,
  };
  const endurance = { id: "workout:cardio", date, label: "Cardio", exercises: [cardio] };
  const mobility = { id: "workout:mobility", date, label: "Posture", exercises: [posture] };

  assert.equal(creditWorkoutProgress(seed, { ...lift, exercises: [] }), seed);
  let state = creditWorkoutProgress(seed, lift);
  assert.deepEqual(state.stats, { ...seed.stats, strength: 32, discipline: 12 });
  assert.deepEqual(skill(state, "discipline"), { ...discipline, level: 2, xp: 1 });
  assert.equal(skill(state, "endurance"), skill(seed, "endurance"));
  assert.equal(skill(state, "posture"), skill(seed, "posture"));
  assert.equal(skill(state, "flex"), skill(seed, "flex"));

  state = JSON.parse(JSON.stringify(state));
  assert.equal(creditWorkoutProgress(state, lift), state);
  const secondLift = creditWorkoutProgress(state, { ...lift, id: "workout:second-lift" });
  assert.equal(secondLift.stats.strength, 33);
  assert.equal(secondLift.stats.discipline, 12);
  state = creditWorkoutProgress(creditWorkoutProgress(state, endurance), mobility);
  assert.equal(creditSleepProgress(state, "invalid", date, 30, date), state);
  state = creditSleepProgress(state, "sleep-entry", date, 7, date);
  assert.equal(creditSleepProgress(state, "another-entry", date, 8, date), state);
  assert.equal(creditSleepProgress(state, "sleep-entry", "2026-11-20", 8, date), state);
  const focus = { id: "m-focus", title: "Focus timer" };
  const hydration = { id: "m-hydrate", title: "Hydration" };
  state = creditMissionProgress(creditMissionProgress(state, focus, date), hydration, date);
  assert.deepEqual(state.stats, {
    strength: 32,
    stamina: 15,
    recovery: 19,
    discipline: 12,
    vitality: 20,
    flexibility: 12,
    focus: 14,
  });
  assert.equal(skill(state, "posture").xp, 28);
  assert.equal(skill(state, "endurance").xp, 43);
  assert.equal(skill(state, "flex").xp, 23);
  assert.equal(state.xp, seed.xp);
  assert.equal(state.level, seed.level);
  state = JSON.parse(JSON.stringify(state));
  assert.equal(creditMissionProgress(state, { ...focus, title: "Regenerated focus" }, date), state);
  assert.equal(creditProgress(state, habitReward("hydration", date, "Hydrate quest")), state);

  const legacy = restoreProgressionClaims({
    ...seed,
    dailyPlan: { date, missions: [{ ...focus, done: true }] },
  });
  assert.equal(legacy.stats, seed.stats);
  assert.equal(legacy.skills, seed.skills);
  assert.equal(creditMissionProgress(legacy, focus, date), legacy);

  const studioCardio = GYM_EXERCISES.find((exercise) => exercise.pattern === "cardio");
  const studioBench = GYM_EXERCISES.find((exercise) => exercise.id === "gym-bench-press");
  const studioSessions = {
    sessions: [
      {
        d: new Date().toISOString(),
        ex: [
          { id: studioCardio.gymMane.id, s: [{ t: 600 }] },
          { id: studioBench.gymMane.id, s: [{ r: 5, k: 1 }] },
          { id: "unknown", s: [{ r: 5 }] },
        ],
      },
      { d: new Date().toISOString(), ex: [{ id: studioBench.gymMane.id, s: [{ r: 0 }] }] },
    ],
  };
  assert.equal(studioStorageKey("guest"), "flutter.questfit-guest.gymmane_v1");
  assert.deepEqual(readStudioWorkouts("{invalid", "guest"), []);
  const [studio, ...extra] = readStudioWorkouts(JSON.stringify(studioSessions), "guest");
  assert.deepEqual(extra, []);
  assert.deepEqual(studio.exercises, [studioCardio]);
  assert.deepEqual(readStudioWorkouts(JSON.stringify(studioSessions), "guest")[0].id, studio.id);
  const firstStudioSession = studioSessions.sessions[0];
  const duplicateTimestamps = readStudioWorkouts(
    JSON.stringify({
      sessions: [
        firstStudioSession,
        firstStudioSession,
        { ...firstStudioSession, ex: [{ id: studioBench.gymMane.id, s: [{ r: 8 }] }] },
      ],
    }),
    "guest",
  );
  assert.equal(new Set(duplicateTimestamps.map((workout) => workout.id)).size, 2);
  const imported = creditWorkoutProgress(state, studio);
  assert.equal(imported.stats.stamina, state.stats.stamina + 1);
  assert.equal(imported.stats.strength, state.stats.strength);
  assert.equal(creditWorkoutProgress(imported, studio), imported);

  const scheduledDay = new Date(2026, 11, 7);
  const schedule = {
    gymSchedule: { mode: "fixed", week: ["test-lifting", "", "", "", "", "", ""], rotation: [] },
  };
  assert.equal(
    scheduledRoutineId({ ...schedule, workoutHistory: [] }, scheduledDay),
    "test-lifting",
  );
  const workoutHistory = [
    { date: "2026-12-07", partial: false, completedMoves: 1 },
    { date: "2026-12-07", partial: false, completedMoves: 1 },
    { date: "2026-11-30", partial: false, completedMoves: 1 },
  ];
  const activity = getWorkoutActivity({ ...schedule, workoutHistory }, "2026-12-07");
  assert.equal(activity.streak, 2);
  assert.equal(activity.longestStreak, 2);
  console.log("Progression regression checks passed.");
} finally {
  await server.close();
}
