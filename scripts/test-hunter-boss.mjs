import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } });

try {
  const bossMod = await server.ssrLoadModule("/src/lib/leveluplife/hunterBoss.ts");
  const savedStateMod = await server.ssrLoadModule("/src/lib/leveluplife/savedState.ts");
  const backupMod = await server.ssrLoadModule("/src/lib/leveluplife/backup.ts");
  const xpMod = await server.ssrLoadModule("/src/lib/leveluplife/engine/xp.ts");

  // 1. Boss catalog & scope guard: only Stone Golem is playable; others are roadmap-only
  assert.equal(bossMod.BOSS_CATALOG.length, 5);
  const stone = bossMod.bossById("stone_golem");
  assert.equal(stone?.playable, true);
  for (const id of ["shadow_wolf", "flame_oni", "frost_serpent", "abyssal_monarch"]) {
    const item = bossMod.bossById(id);
    assert.ok(item, `${id} exists in catalog`);
    assert.equal(item.playable, false, `${id} must stay non-playable in Stage E`);
  }

  // 2. Experience personalization & equipment adaptation + 100% completion reaches 0 HP
  for (const level of ["beginner", "intermediate", "advanced"]) {
    const planBW = bossMod.buildBossEncounterPlan("stone_golem", {
      profile: { level, equipment: [] },
      adaptiveBoost: 0,
    });
    assert.equal(planBW.experience, level);
    assert.ok(planBW.maxHp > 0);
    assert.equal(planBW.session.main.some(m => m.id === "pull-towel-row"), true);

    const planDB = bossMod.buildBossEncounterPlan("stone_golem", {
      profile: { level, equipment: ["dumbbells"] },
      adaptiveBoost: 0,
    });
    assert.equal(planDB.session.main.some(m => m.id === "pull-db-row"), true);

    const planBand = bossMod.buildBossEncounterPlan("stone_golem", {
      profile: { level, equipment: ["bands"] },
      adaptiveBoost: 0,
    });
    assert.equal(planBand.session.main.some(m => m.id === "pull-band-row"), true);

    // Simulate completing every prescribed set cleanly -> HP must drop to exact 0
    const allMoves = [...planBW.session.warmup, ...planBW.session.main, ...planBW.session.cooldown];
    let rec = {
      battleId: `battle-${level}`,
      bossId: "stone_golem",
      status: "active",
      experience: planBW.experience,
      maxHp: planBW.maxHp,
      currentHp: planBW.maxHp,
      appliedEvents: [],
      completedSets: 0,
      totalSets: planBW.totalSets,
      startedAt: 1000,
      updatedAt: 1000,
    };

    allMoves.forEach((move, cursor) => {
      const parsed = xpMod.parseTarget(move.reps);
      const sets = parsed.kind === "reps" ? Math.max(1, parsed.sets) : Math.max(1, parsed.sets ?? 1);
      for (let setNum = 1; setNum <= sets; setNum++) {
        const dmg = bossMod.damageForBossStep("stone_golem", planBW.experience, cursor, setNum, allMoves.length, sets);
        const eventId = `${rec.battleId}:set:${cursor}:${setNum}`;
        rec = bossMod.applyBossDamageEvent(rec, eventId, dmg, 1000 + cursor * 100 + setNum);
        // Replaying the exact same authorized event must be completely idempotent
        const replayed = bossMod.applyBossDamageEvent(rec, eventId, dmg, 2000);
        assert.deepEqual(replayed, rec, "Replayed damage event must not reduce HP twice");
      }
    });

    assert.equal(rec.currentHp, 0, `${level} full workout completion must defeat Stone Golem (0 HP)`);
    assert.equal(rec.status, "completed");
    assert.equal(rec.completedSets, planBW.totalSets);
  }

  // 3. Recovery fatigue adaptation (adaptiveBoost === -1 steps down safely without exceeding ability)
  const fatiguedAdv = bossMod.buildBossEncounterPlan("stone_golem", {
    profile: { level: "advanced", equipment: [] },
    adaptiveBoost: -1,
  });
  assert.equal(fatiguedAdv.experience, "intermediate");

  // 4. Reject negative / invalid damage, completed battles, and duplicate events
  const completedRec = {
    battleId: "b1",
    bossId: "stone_golem",
    status: "completed",
    experience: "beginner",
    maxHp: 500,
    currentHp: 0,
    appliedEvents: ["b1:set:0:1"],
    completedSets: 10,
    totalSets: 10,
    startedAt: 10,
    updatedAt: 20,
    completedAt: 20,
  };
  assert.deepEqual(bossMod.applyBossDamageEvent(completedRec, "new-ev", 100, 30), completedRec);
  assert.deepEqual(
    bossMod.applyBossDamageEvent({ ...completedRec, status: "active", currentHp: 50 }, "neg", -25, 30).currentHp,
    50,
  );

  // 5. Prototype reward policy stays strictly bonus-free
  const initProgress = bossMod.createInitialBossProgress();
  assert.equal(initProgress.rewardPolicy, "prototype-no-bonus");
  assert.equal(bossMod.validHunterBossProgress(initProgress), true);

  // 6. Combat effect mapping differs across movements cleanly
  assert.equal(bossMod.combatEffectForExercise("push-bw", "push").kind, "slash");
  assert.equal(bossMod.combatEffectForExercise("squat-bw", "squat").kind, "earth_impact");
  assert.equal(bossMod.combatEffectForExercise("lunge-bw", "squat").kind, "directional_strike");
  assert.equal(bossMod.combatEffectForExercise("pull-towel-row", "pull").kind, "energy_pull");
  assert.equal(bossMod.combatEffectForExercise("core-plank", "core").kind, "core_surge");

  // 7. savedState validation & backward compatibility (older saves without hunterBoss / bossSession)
  const legacySave = {
    ...savedStateMod.initialState,
    onboarded: true,
    profile: {
      displayName: "Hunter",
      level: "intermediate",
      motivation: "hunter",
      gender: "male",
      goals: ["strength"],
      equipment: [],
    },
  };
  const loadedLegacy = savedStateMod.readSavedState(JSON.stringify(legacySave));
  assert.equal(loadedLegacy.hunterBoss, undefined);
  assert.equal(loadedLegacy.bossSession, undefined);

  // Corrupt boss state must fail validation loudly
  assert.throws(() => savedStateMod.readSavedState(JSON.stringify({
    ...legacySave,
    hunterBoss: {
      battles: { stone_golem: { ...completedRec, currentHp: -10 } },
      defeatedCounts: {},
      rewardPolicy: "prototype-no-bonus",
    },
  })));
  assert.throws(() => savedStateMod.readSavedState(JSON.stringify({
    ...legacySave,
    bossSession: {
      activityId: "w1",
      startedAt: 1,
      order: ["push-bw"],
      cursor: 0,
      currentSet: 1,
      inRest: false,
      completed: [],
      skipped: [],
      session: { warmup: [], main: [{ id: "push-bw", reps: "3 × 10" }], cooldown: [] },
      bossBattle: { bossId: "invalid_boss", battleId: "x" },
      experience: "intermediate",
    },
  })));

  // 8. Backup compatibility & roundtrip preserves hunterBoss and bossSession
  const fullPlan = bossMod.buildBossEncounterPlan("stone_golem", {
    profile: legacySave.profile,
    adaptiveBoost: 0,
  });
  const saveWithBoss = {
    ...legacySave,
    hunterBoss: {
      battles: {
        stone_golem: {
          battleId: "boss-live-1",
          bossId: "stone_golem",
          status: "paused",
          experience: "intermediate",
          maxHp: fullPlan.maxHp,
          currentHp: fullPlan.maxHp - 20,
          appliedEvents: ["boss-live-1:set:0:1"],
          completedSets: 1,
          totalSets: fullPlan.totalSets,
          startedAt: 1000,
          updatedAt: 2000,
        },
      },
      defeatedCounts: { stone_golem: 1 },
      rewardPolicy: "prototype-no-bonus",
    },
    bossSession: {
      activityId: "w-boss-1",
      startedAt: 1000,
      order: [...fullPlan.session.warmup, ...fullPlan.session.main, ...fullPlan.session.cooldown].map(m => m.id),
      cursor: 1,
      currentSet: 1,
      inRest: false,
      completed: ["mob-catcow"],
      completedPositions: [0],
      workingPositions: [0],
      skipped: [],
      bossBattle: { bossId: "stone_golem", battleId: "boss-live-1" },
      experience: "intermediate",
      session: fullPlan.session,
    },
  };
  const roundtrip = savedStateMod.readSavedState(JSON.stringify(saveWithBoss));
  assert.equal(roundtrip.hunterBoss?.battles.stone_golem?.currentHp, fullPlan.maxHp - 20);
  assert.equal(roundtrip.hunterBoss?.defeatedCounts.stone_golem, 1);
  assert.equal(roundtrip.bossSession?.bossBattle.battleId, "boss-live-1");

  const backupData = {
    scope: "guest",
    appState: saveWithBoss,
    body: { measures: [], custom: [] },
    nutrition: { entries: [] },
    studio: null,
    mirrorRows: [],
    photosIncluded: false,
    preferences: { mirrorOptIn: "0", demoGender: "male", guest: "1" },
  };
  const fileFor = async blob => new File([blob], "QuestFit-Backup.json", { type: "application/json" });
  const encoded = await backupMod.encodeBackupData(backupData, "hunter-boss-pass");
  const reopened = await backupMod.inspectBackup(await fileFor(encoded.blob), "hunter-boss-pass");
  assert.equal(reopened.data.appState.hunterBoss?.battles.stone_golem?.status, "paused");
  assert.equal(reopened.data.appState.hunterBoss?.battles.stone_golem?.currentHp, fullPlan.maxHp - 20);
  assert.equal(reopened.data.appState.bossSession?.bossBattle.bossId, "stone_golem");

  console.log("test-hunter-boss: PASS");
} finally {
  await server.close();
}
