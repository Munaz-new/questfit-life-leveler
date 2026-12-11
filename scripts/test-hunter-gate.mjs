import assert from "node:assert/strict";
import { mock } from "node:test";
import { createServer } from "vite";

const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } });
const DAY = 86_400_000;
const hours = { wakeTime: "08:00", sleepTime: "22:00" };
const noon = Date.parse("2026-12-07T12:00:00Z");
try {
  const load = name => server.ssrLoadModule(`/src/lib/leveluplife/${name}.ts`);
  const { activeGateStageId, describeGateAvailability, gateOfferLifecycle, gateObjectives, gateWorkoutBinding, recordGateStage, refreshHunterGate, respondToGate, setGateOfferPrescription, validHunterGate, visibleGateOffer } =
    await load("hunterGate");
  const { buildGateStagePrescription, estimateGateOfferSummary, gateTrainingLevel, planGateStage, sanitizeGatePrescription } = await load("hunterGateTraining");
  const { resolveHunterBanner, resolveHunterMedia } = await load("hunterMedia");
  const { initialState, readSavedState } = await load("savedState");
  const { encodeBackupData, inspectBackup } = await load("backup");
  mock.timers.enable({ apis: ["Date"], now: noon });

  const generate = (kind, now = noon) => {
    const samples = [0, kind, 0, 0, 0.8, 0, 0];
    return refreshHunterGate(undefined, now, hours, "UTC", () => samples.shift());
  };
  const noReroll = () => assert.fail("A persisted schedule must never consume random samples.");
  for (const [roll, category] of [[0, "s"], [0.7999, "s"], [0.8, "legendary"], [0.9999, "legendary"]]) {
    const gate = generate(roll);
    assert.ok(validHunterGate(gate));
    const [first, second] = gate.weeks[0].offers;
    assert.equal(first.category, category);
    assert.equal(second.category, "legendary");
    assert.ok(second.day - first.day >= 2);
    const copy = JSON.parse(JSON.stringify(gate));
    assert.equal(refreshHunterGate(copy, noon, { wakeTime: "18:00" }, "Pacific/Honolulu", noReroll), copy);
    assert.equal(refreshHunterGate(copy, noon - 7 * DAY, hours, "Asia/Kolkata", noReroll), copy);
  }
  for (const zone of ["America/New_York", "Asia/Kolkata", "Australia/Lord_Howe"]) {
    const now = Date.parse("2026-03-08T04:00:00Z");
    const late = refreshHunterGate(undefined, now, hours, zone, () => 0.999);
    assert.ok(validHunterGate(late), zone);
    assert.equal(late.weeks[0].offers[1].day, 6);
    const rolled = refreshHunterGate(late, now + 7 * DAY, hours, "UTC", () => 0);
    assert.ok(validHunterGate(rolled), zone);
    assert.equal(rolled.weeks.length, 2);
    assert.ok(rolled.weeks.at(-1).offers[0].day >= 1);
    const jumped = refreshHunterGate(rolled, now + 70 * DAY, hours, zone, () => 0);
    assert.equal(jumped.weeks.length, 1);
    assert.equal(visibleGateOffer(jumped, now), undefined);
  }

  const HOUR = DAY / 24;
  const scheduled = generate(0.1);
  const first = visibleGateOffer(scheduled, noon);
  assert.equal(first.stages.length, 0);
  assert.equal(first.acceptExpiresAt, first.opensAt + 12 * HOUR);
  assert.equal(first.expiresAt - first.opensAt, 12 * HOUR);
  // Late S-Rank acceptance near end of 12h acceptance window grants full 24h completion window.
  const lateAcceptAt = first.opensAt + 11 * HOUR;
  const lateAccepted = respondToGate(scheduled, first.id, "accept", lateAcceptAt);
  const lateOffer = visibleGateOffer(lateAccepted, lateAcceptAt);
  assert.equal(lateOffer.acceptedAt, lateAcceptAt);
  assert.equal(lateOffer.completeExpiresAt, lateAcceptAt + 24 * HOUR);
  assert.equal(lateOffer.expiresAt, lateAcceptAt + 24 * HOUR);
  assert.equal(respondToGate(lateAccepted, first.id, "accept", lateAcceptAt + HOUR), lateAccepted);
  assert.ok(validHunterGate(lateAccepted));
  const declined = respondToGate(scheduled, first.id, "decline", noon);
  assert.equal(visibleGateOffer(declined, noon), undefined);
  assert.equal(respondToGate(declined, first.id, "accept", noon), declined);
  assert.equal(visibleGateOffer({ ...scheduled, enabled: false }, noon), undefined);
  const expired = refreshHunterGate(scheduled, first.expiresAt, hours, "UTC", noReroll);
  assert.equal(expired.weeks[0].offers[0].status, "expired");
  assert.equal(respondToGate(expired, first.id, "accept", noon), expired);
  const accepted = respondToGate(scheduled, first.id, "accept", noon);
  assert.equal(respondToGate(accepted, first.id, "accept", noon), accepted);
  assert.equal(visibleGateOffer({ ...accepted, enabled: false }, noon).status, "accepted");
  const abandoned = respondToGate(accepted, first.id, "abandon", noon);
  assert.equal(abandoned.weeks[0].offers[0].status, "abandoned");
  assert.equal(respondToGate(abandoned, first.id, "accept", noon), abandoned);

  const state = {
    ...initialState, onboarded: true, xp: 42, level: 15,
    profile: { displayName: "Gate test", level: "beginner", lifestyle: "office", equipment: ["none"], goals: [],
      primaryGoal: "general_fitness", energy: 3, stress: 3, ...hours },
    trainingPreferences: { durationMin: 10, focus: "balanced" },
  };
  const workoutHistory = Array.from({ length: 4 }, (_, i) => ({
    date: `2026-12-0${6 - i}`, protocolId: "full_body", completedMoves: 3, partial: false,
    loggedSets: [{ exerciseId: "squat-bw", reps: 8, rpe: 6 }],
  }));
  // Saved experience drives Gate difficulty directly, never player level or missing RPE logs.
  for (const level of ["beginner", "intermediate", "advanced"]) {
    const experienced = { ...state, level: level === "beginner" ? 200 : 1, profile: { ...state.profile, level }, workoutHistory: [] };
    assert.equal(gateTrainingLevel(experienced), level);
    const plan = planGateStage(experienced, accepted, visibleGateOffer(accepted, noon), noon, []);
    assert.ok(plan.workout, plan.unavailable);
    assert.equal(plan.workout.experience, level);
    assert.equal(plan.workout.session.main.length, 6);
    assert.ok(plan.workout.session.main.every(move => move.equipment === "none"));
    const plank = plan.workout.session.main.find(move => move.id === "core-plank");
    assert.equal(plank?.reps, level === "beginner" ? "2 × 20s" : level === "intermediate" ? "2 × 40s" : "2 × 60s");
  }

  // Accepted Gate quests generate dedicated workouts instead of reusing the scheduled daily routine,
  // and stay accessible on rest days or after ordinary training while preserving the schedule.
  const routine = { id: "planned", name: "My workout plan", exercises: [{ id: "squat-bw", target: "1 × 8", rest: 40 }] };
  const stateWithPlan = { ...state, routines: [routine],
    gymSchedule: { mode: "fixed", week: ["planned", "", "", "", "", "", ""], rotation: [] } };
  const gatePlan = planGateStage(stateWithPlan, accepted, visibleGateOffer(accepted, noon), noon, []);
  assert.notEqual(gatePlan.workout?.id, "routine-planned");
  assert.equal(gatePlan.workout?.session.main.length, 6);
  const rest = { ...stateWithPlan, gymSchedule: { ...stateWithPlan.gymSchedule, week: ["", "planned", "", "", "", "", ""] } };
  const restPlan = planGateStage(rest, accepted, visibleGateOffer(accepted, noon), noon, []);
  assert.ok(restPlan.workout, restPlan.unavailable);
  assert.match(restPlan.workout.advisory, /rest day/i);
  const afterStudio = planGateStage(state, accepted, visibleGateOffer(accepted, noon), noon, [{ date: "2026-12-07" }]);
  assert.ok(afterStudio.workout, afterStudio.unavailable);
  assert.match(afterStudio.workout.advisory, /already recorded/i);

  // Persisted prescription, customization, anti-bypass clamping, and lifecycle states.
  const acceptedOffer = visibleGateOffer(accepted, noon);
  const initialRx = buildGateStagePrescription(state, acceptedOffer, noon);
  const persistedGate = setGateOfferPrescription(accepted, acceptedOffer.id, initialRx);
  assert.ok(validHunterGate(persistedGate));
  assert.equal(gateOfferLifecycle(visibleGateOffer(persistedGate, noon), null, noon), "accepted");
  const customRx = sanitizeGatePrescription(visibleGateOffer(persistedGate, noon), state, [
    { id: "push-incline", reps: "1 × 0", rest: 30, role: "push" },
    ...initialRx.moves.slice(1),
  ]);
  assert.ok(customRx?.customized);
  assert.equal(customRx.moves[0].reps, "1 × 4");
  const invalidCustom = sanitizeGatePrescription(visibleGateOffer(persistedGate, noon), state, initialRx.moves.slice(0, 2));
  assert.equal(invalidCustom, null);
  const liveSession = { hunterGate: gateWorkoutBinding(acceptedOffer), startedAt: acceptedOffer.expiresAt - 60_000 };
  assert.equal(gateOfferLifecycle(acceptedOffer, liveSession, acceptedOffer.expiresAt + 60_000), "in_progress");
  const keptAlive = refreshHunterGate(accepted, acceptedOffer.expiresAt + 60_000, hours, "UTC", noReroll, liveSession);
  assert.equal(keptAlive.weeks[0].offers[0].status, "accepted");
  const recordedAfterGrace = recordGateStage(keptAlive, liveSession, "grace-clear", acceptedOffer.expiresAt + 120_000, true);
  assert.equal(recordedAfterGrace.weeks[0].offers[0].status, "completed");
  assert.ok(validHunterGate(recordedAfterGrace));
  assert.ok(workoutHistory.length === 4);

  let gate = generate(0.9);
  gate = respondToGate(gate, visibleGateOffer(gate, noon).id, "accept", noon);
  let offer = visibleGateOffer(gate, noon);
  assert.equal(offer.acceptExpiresAt, offer.opensAt + 24 * HOUR);
  assert.equal(offer.completeExpiresAt, offer.acceptedAt + 2 * DAY);
  assert.equal(offer.expiresAt - offer.acceptedAt, 2 * DAY);
  // Late Legendary acceptance (e.g. 23h after open) grants full 48h completion window.
  const legScheduled = generate(0.9);
  const legOpen = visibleGateOffer(legScheduled, noon);
  const legLateAt = legOpen.opensAt + 23 * HOUR;
  const legLateAccepted = respondToGate(legScheduled, legOpen.id, "accept", legLateAt);
  const legLateOffer = visibleGateOffer(legLateAccepted, legLateAt);
  assert.equal(legLateOffer.completeExpiresAt, legLateAt + 2 * DAY);
  assert.equal(legLateOffer.expiresAt - legLateOffer.acceptedAt, 2 * DAY);
  // Overlapping offer while quest active cannot be accepted.
  const weekWithTwo = refreshHunterGate(legLateAccepted, legLateAt + DAY, hours, "UTC", noReroll);
  assert.equal(visibleGateOffer(weekWithTwo, legLateAt + DAY)?.id, legOpen.id);
  const secondWeekOffer = weekWithTwo.weeks[0].offers[1];
  assert.equal(respondToGate(weekWithTwo, secondWeekOffer.id, "accept", Math.max(legLateAt + DAY, secondWeekOffer.opensAt)), weekWithTwo);
  // Legacy v1.34 single-deadline accepted/completed offer migration preserves original expiresAt & terminal statuses without reopening.
  const legacyGate = structuredClone(recordedAfterGrace);
  const legO0 = legacyGate.weeks[0].offers[0];
  delete legO0.acceptExpiresAt;
  delete legO0.completeExpiresAt;
  legO0.acceptedAt = legO0.opensAt;
  legO0.expiresAt = legO0.opensAt + DAY;
  legO0.stages[0].completedAt = legO0.opensAt + 60_000;
  delete legacyGate.weeks[0].offers[1].acceptExpiresAt;
  delete legacyGate.weeks[0].offers[1].completeExpiresAt;
  legacyGate.weeks[0].offers[1].expiresAt = legacyGate.weeks[0].offers[1].opensAt + (legacyGate.weeks[0].offers[1].category === "legendary" ? 2 * DAY : DAY);
  assert.ok(validHunterGate(legacyGate));
  const migratedLegacy = readSavedState(JSON.stringify({ ...state, hunterGate: legacyGate }));
  assert.equal(migratedLegacy.hunterGate.weeks[0].offers[0].status, "completed");
  assert.equal(migratedLegacy.hunterGate.weeks[0].offers[0].expiresAt, legO0.opensAt + DAY);
  // Tampered dual-timer completion deadline is rejected cleanly.
  const tamperedDual = structuredClone(lateAccepted);
  tamperedDual.weeks[0].offers[0].completeExpiresAt += 1000;
  assert.equal(validHunterGate(tamperedDual), false);
  assert.deepEqual(gateObjectives(offer).map(stage => stage.kind), ["strength", "endurance", "recovery"]);
  const active = (offer, startedAt) => ({ hunterGate: gateWorkoutBinding(offer), startedAt });
  const strength = planGateStage(state, gate, offer, noon, []);
  assert.ok(strength.workout, strength.unavailable);
  const strengthSummary = estimateGateOfferSummary(state, offer, noon);
  assert.equal(strengthSummary?.durationMin, strength.workout.durationMin);
  assert.equal(strengthSummary?.exerciseCount, strength.workout.exerciseCount);
  assert.equal(recordGateStage(gate, active(offer, noon), "strength", noon + 10, false), gate);
  gate = recordGateStage(gate, active(offer, noon), "strength", noon + 1000, true);
  const secondOffer = visibleGateOffer(gate, noon + 1000);
  assert.match(planGateStage(state, gate, secondOffer, noon + 1000, []).unavailable, /later calendar day/);
  assert.equal(recordGateStage(gate, active(offer, noon), "strength", noon + 1000, true), gate);
  const nextDay = noon + DAY;
  mock.timers.setTime(nextDay);
  const trained = { ...state, workoutHistory: [{ date: "2026-12-07", protocolId: "full_body", completedMoves: 3, partial: false,
    loggedSets: strength.workout.session.main.map(move => ({ exerciseId: move.id, reps: 8, rpe: 7 })) }] };
  const endurance = planGateStage(trained, gate, secondOffer, nextDay, []);
  assert.ok(endurance.workout?.session.main.some(move => move.pattern === "cardio"), endurance.unavailable);
  assert.equal(recordGateStage(gate, active(secondOffer, nextDay), "strength", nextDay + 1000, true), gate);
  gate = recordGateStage(gate, active(secondOffer, nextDay), "endurance", nextDay + 1000, true);
  offer = visibleGateOffer(gate, nextDay + 1000);
  const recovery = planGateStage(stateWithPlan, gate, offer, nextDay + 1000, []);
  assert.ok(recovery.workout?.session.main.every(move => move.pattern === "mobility"), recovery.unavailable);
  gate = recordGateStage(gate, active(offer, nextDay + 1000), "recovery", nextDay + 2000, true);
  assert.equal(gate.weeks[0].offers[0].status, "completed");
  assert.equal(visibleGateOffer(gate, nextDay + 2000), undefined);

  // v1.34: dedicated hunterSession isolation, instructor preference persistence, and honest media resolution.
  const hunterOrder = [
    ...strength.workout.session.warmup,
    ...strength.workout.session.main,
    ...strength.workout.session.cooldown,
  ].map(move => move.id);
  const dedicatedHunterSession = {
    activityId: "workout:gate-test",
    protocolId: strength.workout.id,
    startedAt: noon,
    cursor: 0,
    completed: [],
    skipped: [],
    setProgress: {},
    loggedSets: [],
    order: hunterOrder,
    session: strength.workout.session,
    restEndsAt: null,
    hunterGate: gateWorkoutBinding(secondOffer),
    experience: strength.workout.experience,
  };
  const sessionAppState = {
    ...state,
    hunterGate: gate,
    hunterSession: dedicatedHunterSession,
    hunterInstructor: "human",
    activeSession: null,
  };
  const normalizedHunterSession = JSON.parse(JSON.stringify(dedicatedHunterSession));
  const parsedSession = readSavedState(JSON.stringify(sessionAppState));
  assert.deepEqual(parsedSession.hunterSession, normalizedHunterSession);
  assert.equal(parsedSession.hunterInstructor, "human");
  assert.equal(parsedSession.activeSession, null);
  assert.throws(() => readSavedState(JSON.stringify({ ...sessionAppState, hunterInstructor: "robot" })), /Hunter instructor/);
  assert.throws(() => readSavedState(JSON.stringify({
    ...sessionAppState,
    hunterSession: { ...dedicatedHunterSession, hunterGate: undefined },
  })), /Hunter session/);
  const legPlank = strength.workout.session.main.find(move => move.id === "core-plank");
  assert.equal(legPlank?.reps, "2 × 30s");

  assert.equal(resolveHunterMedia("push-bw", "anime").kind, "anime");
  assert.equal(resolveHunterMedia("push-bw", "human").kind, "human");
  assert.equal(resolveHunterMedia("core-birddog", "human").kind, "human");
  assert.equal(resolveHunterMedia("gym-mountain-climber", "human").kind, "human");
  assert.equal(resolveHunterMedia("gym-outdoor-run", "human").kind, "human");
  assert.equal(resolveHunterMedia("lunge-bw", "human").kind, "diagram");
  assert.ok(resolveHunterBanner("s"));
  assert.ok(resolveHunterBanner("legendary"));
  const missingAnime = resolveHunterMedia("rec-childs-pose", "anime");
  assert.equal(missingAnime.available, false);
  assert.equal(missingAnime.kind, "diagram");
  assert.match(missingAnime.notice, /diagram/i);
  assert.equal(resolveHunterMedia("non-existent-move", "anime").kind, "missing");

  // Un-customized prescription never keeps Beginner targets if profile was raised to Advanced.
  const freshLegGate = respondToGate(generate(0.9), visibleGateOffer(generate(0.9), noon).id, "accept", noon);
  const freshLegOffer = visibleGateOffer(freshLegGate, noon);
  const staleBeginnerOffer = {
    ...freshLegOffer,
    prescriptions: {
      [activeGateStageId(freshLegOffer)]: buildGateStagePrescription(
        { ...state, profile: { ...state.profile, level: "beginner" } },
        freshLegOffer,
        noon,
      ),
    },
  };
  const advState = { ...state, profile: { ...state.profile, level: "advanced" } };
  const advPlan = planGateStage(advState, freshLegGate, staleBeginnerOffer, noon, []);
  assert.equal(advPlan.workout?.experience, "advanced");
  assert.equal(advPlan.workout?.session.main[0].reps, "3 × 25");

  const data = { scope: "guest", appState: sessionAppState, body: null, nutrition: null, studio: null,
    mirrorRows: [], photosIncluded: false, preferences: { guest: null, mirrorOptIn: null, demoGender: null } };
  const { blob } = await encodeBackupData(data, "offline test phrase");
  const { data: restored } = await inspectBackup(new File([blob], "Gate.qfit"), "offline test phrase");
  assert.deepEqual(restored.appState.hunterGate, gate);
  assert.deepEqual(restored.appState.hunterSession, normalizedHunterSession);
  assert.equal(restored.appState.hunterInstructor, "human");
  assert.equal(restored.appState.activeSession, null);
  assert.equal(restored.appState.xp, 42);
  assert.deepEqual(restored.appState.stats, state.stats);
  assert.equal(readSavedState(JSON.stringify(state)).hunterGate, undefined);
  const badGate = structuredClone(gate);
  badGate.weeks[0].offers[0].stages[1].activityId = "strength";
  assert.throws(() => readSavedState(JSON.stringify({ ...state, hunterGate: badGate })), /Hunter’s Gate/);
  await assert.rejects(encodeBackupData({ ...data, appState: { ...state, hunterGate: badGate } }, ""), /Hunter’s Gate/);

  // Scheduling explanation audit (must never mutate persisted schedules)
  assert.match(describeGateAvailability(undefined, noon), /initialize/i);
  assert.match(describeGateAvailability({ ...scheduled, enabled: false }, noon), /paused/i);
  const preOpenMsg = describeGateAvailability(scheduled, scheduled.weeks[0].offers[0].opensAt - HOUR);
  assert.match(preOpenMsg, /windows remain/i);
  const allExpired = refreshHunterGate(scheduled, scheduled.weeks[0].offers[1].expiresAt + HOUR, hours, "UTC", noReroll);
  assert.match(describeGateAvailability(allExpired, scheduled.weeks[0].offers[1].expiresAt + HOUR), /already closed/i);
  console.log("Gate schedules, roll boundaries, persistence, clock rollback, lifecycle, experience and recovery, Legendary stages, and encrypted backup passed.");
} finally {
  mock.timers.reset();
  await server.close();
}
