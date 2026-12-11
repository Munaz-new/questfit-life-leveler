import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } });
const DAY = 86_400_000;
const monday = Date.parse("2026-12-07T00:00:00Z");
const dayOf = now => new Date(now).toISOString().slice(0, 10);
try {
  const load = file => server.ssrLoadModule(`/src/lib/leveluplife/${file}.ts`);
  const { initialState, readSavedState } = await load("savedState");
  const { refreshHunterGate, respondToGate, recordGateStage, gateWorkoutBinding, gateRewardId } = await load("hunterGate");
  const { creditClearedGate, clearedGateForWorkout, qualifiesGateStage, repairMissingGateRewards } = await load("hunterGateRewards");
  const { awardHunterXp, weeklySpecialXp, workoutXpAllowance } = await load("hunterXp");
  const { coinBalance, grantGateInventory, hunterStoreCatalog, inventoryRewardIds, openInventoryChest, ownedItems, purchaseStoreItem, storePurchaseStatus, toggleInventoryItem, validHunterInventory } = await load("hunterInventory");
  const { hunterTitleProgress, toggleHunterTitle } = await load("hunterTitles");
  const { creditWorkoutProgress } = await load("progression");
  const { encodeBackupData, inspectBackup, restoreBackup } = await load("backup");
  const hours = { wakeTime: "08:00", sleepTime: "22:00" };
  const model = { ...initialState, level: 14, xp: 550, hunterXpModel: "ascension" };
  const types = {
    strength: [{ category: "strength_lower", pattern: "squat" }],
    endurance: [{ category: "cardio_walking", pattern: "cardio" }],
    recovery: [{ category: "recovery_mobility", pattern: "mobility" }],
  };
  const open = (chosen, categoryRoll) => {
    const rolls = [chosen, categoryRoll, 0, 0, categoryRoll, 0, 0];
    return refreshHunterGate(undefined, monday, hours, "UTC", () => rolls.shift());
  };

  function finishStage(state, offer, activityId, startAt, type, complete = true) {
    const date = dayOf(startAt);
    const earnedAt = new Date(startAt + 60_000).toISOString();
    const summary = { activityId, date, protocolId: "full_body", completedMoves: 1, partial: !complete, xpEarned: 0 };
    const base = creditWorkoutProgress(state, { id: activityId, date, label: "Recorded workout", exercises: types[type] });
    const finished = { ...base, workoutHistory: [summary, ...base.workoutHistory], lastSummary: summary };
    const recorded = recordGateStage(state.hunterGate, { startedAt: startAt, hunterGate: gateWorkoutBinding(offer) },
      activityId, Date.parse(earnedAt), complete && qualifiesGateStage(state.hunterGate, offer.id, base.progressionRewards?.[activityId]));
    return recorded === state.hunterGate ? finished : creditClearedGate(finished, recorded, activityId, state.level, date, earnedAt, { rarity: 0.99, item: 0 });
  }

  const sSchedule = open(0, 0);
  const sOffer = sSchedule.weeks[0].offers[0];
  const accepted = { ...model, hunterGate: respondToGate(sSchedule, sOffer.id, "accept", sOffer.opensAt) };
  const activeS = accepted.hunterGate.weeks[0].offers[0];
  assert.equal(clearedGateForWorkout(finishStage(accepted, activeS, "skipped", sOffer.opensAt, "strength", false), "skipped"), undefined);
  const capDate = dayOf(sOffer.opensAt);
  const cap = { ...accepted, workoutHistory: [{ activityId: "earlier", date: capDate, protocolId: "full_body", xpEarned: 160 }] };
  const clearedS = finishStage(cap, activeS, "s-clear", sOffer.opensAt, "strength");
  const sId = gateRewardId(sOffer);
  const awarded = clearedS.hunterXpRewards[sId];
  assert.equal(awarded.amount, 250);
  assert.equal(clearedS.level, 15);
  assert.equal(clearedS.xp, 100);
  assert.equal(clearedS.hunterPromotions[0].to, "D");
  assert.deepEqual(workoutXpAllowance(clearedS, capDate), { earned: 160, remaining: 0, uncertain: false });
  assert.deepEqual(clearedS.progressionRewards[sId].points, { strength: 3 });
  assert.deepEqual(clearedS.progressionRewards[sId].skillXp, { discipline: 40 });
  assert.equal(awardHunterXp(clearedS, awarded, awarded.earnedAt), clearedS);
  const reopened = readSavedState(JSON.stringify(clearedS));
  assert.equal(awardHunterXp(reopened, awarded, awarded.earnedAt), reopened);
  const otherSlot = { ...awarded, id: sId.replace(/:0$/, ":1") };
  assert.equal(awardHunterXp(reopened, otherSlot, awarded.earnedAt), reopened);

  let state = { ...model, hunterGate: open(0.999, 0.9) };
  for (let index = 0; index < 2; index++) {
    const offer = state.hunterGate.weeks[0].offers[index];
    assert.ok(offer.day === (index === 0 ? 4 : 6));
    state.hunterGate = respondToGate(state.hunterGate, offer.id, "accept", offer.opensAt);
    const trial = state.hunterGate.weeks[0].offers[index];
    assert.equal(finishStage(state, trial, "wrong-category", offer.opensAt, "recovery").hunterGate, state.hunterGate);
    for (const [stage, type] of Object.keys(types).entries()) {
      const now = offer.opensAt + (stage ? DAY + stage * 120_000 : 0);
      if (index === 1 && stage === 1) {
        state.hunterGate = refreshHunterGate(state.hunterGate, now, hours, "UTC", () => 0);
      }
      const current = state.hunterGate.weeks[0].offers[index];
      state = finishStage(state, current, `legendary-${index}-${stage}`, now, type);
      assert.equal(Boolean(clearedGateForWorkout(state, `legendary-${index}-${stage}`)), stage === 2);
    }
    const id = gateRewardId(offer);
    assert.equal(state.hunterXpRewards[id].amount, 500);
    assert.deepEqual(state.progressionRewards[id].points, { strength: 2, stamina: 2, recovery: 1, flexibility: 1 });
    assert.deepEqual(state.progressionRewards[id].skillXp, { discipline: 27, endurance: 27, flex: 26 });
  }
  assert.equal(Object.values(state.hunterXpRewards).filter(entry => entry.source === "special-quest").length, 2);
  assert.equal(weeklySpecialXp(state.hunterXpRewards, state.hunterGate, monday + 6 * DAY), 1000);
  assert.equal(weeklySpecialXp(state.hunterXpRewards, state.hunterGate, monday + 7 * DAY), 0);
  assert.equal(Object.values(state.hunterXpRewards).at(-1).date, "2026-12-14");

  assert.equal(coinBalance(clearedS.hunterInventory), 250);
  assert.equal(clearedS.hunterInventory.chests[inventoryRewardIds(sId).chestId].tier, "epic");
  assert.equal(coinBalance(state.hunterInventory), 1000);
  const chestIds = Object.keys(state.hunterInventory.chests);
  assert.equal(chestIds.length, 2);
  const unopened = state.hunterInventory;
  const itemId = unopened.chests[chestIds[0]].itemId;
  assert.equal(unopened.chests[chestIds[0]].tier, "legendary");
  assert.equal(ownedItems(unopened).size, 0);
  assert.equal(toggleInventoryItem(unopened, itemId), unopened);
  const openedAt = "2026-12-15T00:00:00.000Z";
  assert.equal(openInventoryChest(unopened, chestIds[0], "2026-01-01T00:00:00.000Z"), unopened);
  let inventory = openInventoryChest(unopened, chestIds[0], openedAt);
  assert.equal(inventory.chests[chestIds[0]].itemId, itemId);
  assert.equal(openInventoryChest(inventory, chestIds[0], openedAt), inventory);
  inventory = openInventoryChest(inventory, chestIds[1], openedAt);
  assert.equal(ownedItems(inventory).get(itemId).length, 2);
  assert.equal(coinBalance(inventory), 1000);
  inventory = toggleInventoryItem(inventory, itemId);
  assert.equal(inventory.equipped.emblem, itemId);
  assert.equal(toggleInventoryItem(inventory, itemId).equipped.emblem, undefined);
  state = { ...state, hunterInventory: inventory };

  const payload = { scope: "guest", appState: state, body: null, nutrition: null, studio: null,
    photosIncluded: false, mirrorRows: [], preferences: { guest: null, mirrorOptIn: null, demoGender: null } };
  const { blob } = await encodeBackupData(payload, "isolated-passphrase");
  const restored = (await inspectBackup(new File([blob], "sample.qfit"), "isolated-passphrase")).data.appState;
  assert.deepEqual(restored.hunterXpRewards, state.hunterXpRewards);
  assert.deepEqual(restored.progressionRewards, state.progressionRewards);
  assert.deepEqual(restored.hunterGate, state.hunterGate);
  assert.deepEqual(restored.hunterInventory, inventory);
  assert.equal(coinBalance(restored.hunterInventory), 1000);
  const beforeOpening = { ...payload, appState: { ...state, hunterInventory: unopened } };
  const unencrypted = await encodeBackupData(beforeOpening, "");
  const returned = (await inspectBackup(new File([unencrypted.blob], "sealed.qfit"), "")).data.appState.hunterInventory;
  assert.deepEqual(returned, unopened);
  assert.equal(openInventoryChest(returned, chestIds[0], openedAt).chests[chestIds[0]].itemId, itemId);
  const old = structuredClone(payload);
  delete old.appState.hunterInventory;
  for (const reward of Object.values(old.appState.hunterXpRewards)) delete reward.inventoryVersion;
  const stageB = (await inspectBackup(new File([(await encodeBackupData(old, "")).blob], "stage-b.qfit"), "")).data.appState;
  assert.equal(stageB.hunterInventory, undefined);
  assert.equal(stageB.xp, state.xp);
  assert.deepEqual(stageB.hunterXpRewards, old.appState.hunterXpRewards);
  assert.equal(readSavedState(JSON.stringify(old.appState)).hunterInventory, undefined);
  const firstCoin = Object.keys(inventory.coinTransactions)[0];
  for (const corrupt of [
    saved => { saved.coinTransactions[firstCoin].amount = -250; },
    saved => { saved.coinTransactions[firstCoin].amount = Infinity; },
    saved => { saved.coinTransactions[firstCoin].amount = null; },
    saved => { saved.coinTransactions.duplicate = { ...saved.coinTransactions[firstCoin] }; },
    saved => { delete saved.chests[chestIds[0]]; },
    saved => { saved.chests[chestIds[0]].itemId = "rare-emblem"; },
    saved => { saved.chests[chestIds[0]].openedAt = "invalid"; },
    saved => { saved.equipped.emblem = "rare-emblem"; },
  ]) {
    const invalid = structuredClone(payload);
    corrupt(invalid.appState.hunterInventory);
    await assert.rejects(encodeBackupData(invalid, ""), /Hunter Inventory/);
    await assert.rejects(restoreBackup(invalid, "guest"), /Hunter Inventory/);
  }
  await assert.rejects(encodeBackupData({ ...payload, appState: { ...state, hunterInventory: undefined } }, ""), /Hunter Inventory/);

  const priorStageA = { ...payload, appState: { ...state, hunterXpRewards: {}, progressionRewards: {}, hunterInventory: undefined } };
  const legacy = (await inspectBackup(new File([(await encodeBackupData(priorStageA, "")).blob], "older.qfit"), "")).data.appState;
  assert.equal(legacy.hunterGate.weeks[0].offers[0].status, "completed");
  assert.deepEqual(legacy.hunterXpRewards, {});

  const lastId = Object.keys(state.hunterXpRewards).at(-1);
  for (const invalid of [null, NaN, Infinity, -1, "500", 499]) {
    const purchasedAt = "2026-12-15T08:00:00.000Z";
  assert.deepEqual(hunterStoreCatalog.map(item => item.price), [100, 250, 500, 750, 1000, 2500, 5000, 10000]);
  assert.deepEqual(storePurchaseStatus(inventory, "store-monarch-aura"), { status: "insufficient", shortfall: 4000 });
  assert.equal(purchaseStoreItem(inventory, "store-monarch-aura", purchasedAt), inventory);
  assert.equal(purchaseStoreItem(inventory, "unlisted-xp", purchasedAt), inventory);
  assert.equal(purchaseStoreItem(inventory, "store-comet-icon", "malformed"), inventory);
  let storeInventory = purchaseStoreItem(inventory, "store-comet-icon", purchasedAt);
  assert.equal(coinBalance(storeInventory), 900);
  assert.equal(ownedItems(storeInventory).get("store-comet-icon").length, 1);
  assert.equal(purchaseStoreItem(storeInventory, "store-comet-icon", purchasedAt), storeInventory);
  storeInventory = toggleInventoryItem(storeInventory, "store-comet-icon");
  assert.equal(storeInventory.equipped.icon, "store-comet-icon");
  assert.equal(toggleInventoryItem(storeInventory, "store-wayfinder-emblem"), storeInventory);
  assert.deepEqual(storeInventory.chests, inventory.chests);

  const unlocked = hunterTitleProgress(state).filter(title => title.unlockedAt !== undefined);
  assert.deepEqual(unlocked.map(title => title.id), ["gate-walker", "legendary-hunter"]);
  const earliest = Object.values(state.hunterXpRewards)[0].earnedAt;
  assert.equal(unlocked[0].unlockedAt, Date.parse(earliest));
  assert.equal(toggleHunterTitle(state, "eternal-ascendant"), undefined);
  const hunterTitles = toggleHunterTitle(state, "legendary-hunter");
  assert.equal(hunterTitles.equipped, "legendary-hunter");
  assert.equal(toggleHunterTitle({ ...state, hunterTitles }, "legendary-hunter").equipped, undefined);
  const upgraded = { ...payload, appState: { ...state, hunterInventory: storeInventory, hunterTitles } };
  for (const password of ["", "isolated-store-passphrase"]) {
    const { blob } = await encodeBackupData(upgraded, password);
    const { data: restored } = await inspectBackup(new File([blob], "Store.qfit"), password);
    assert.deepEqual(restored.appState.hunterInventory, storeInventory);
    assert.deepEqual(restored.appState.hunterTitles, hunterTitles);
    assert.equal(purchaseStoreItem(restored.appState.hunterInventory, "store-comet-icon", purchasedAt).coinTransactions["purchase:store-comet-icon"].amount, -100);
    assert.equal(coinBalance(restored.appState.hunterInventory), 900);
  }
  for (const corrupt of [
    saved => { saved.hunterInventory.coinTransactions["purchase:store-comet-icon"].amount = -50; },
    saved => { saved.hunterInventory.coinTransactions["purchase:store-comet-icon"].purchasedAt = ""; },
    saved => {
      const itemId = "store-monarch-aura";
      const id = `purchase:${itemId}`;
      saved.hunterInventory.coinTransactions[id] = { id, itemId, purchasedAt, amount: -5000, source: "store" };
    },
    saved => { saved.hunterTitles.equipped = "monarchs-champion"; },
  ]) {
    const invalid = structuredClone(upgraded);
    corrupt(invalid.appState);
    await assert.rejects(encodeBackupData(invalid, ""), /Hunter Inventory|Hunter titles/);
    await assert.rejects(restoreBackup(invalid, "guest"), /Hunter Inventory|Hunter titles/);
  }
  const reordered = structuredClone(upgraded);
  const ledger = reordered.appState.hunterInventory.coinTransactions;
  reordered.appState.hunterInventory.coinTransactions = { "purchase:store-comet-icon": ledger["purchase:store-comet-icon"], ...ledger };
  await assert.rejects(encodeBackupData(reordered, ""), /Hunter Inventory/);

  // Exercise every catalogue debit from its own earned balance. This keeps
  // the intentionally expensive cosmetics out of the short quest fixture.
  let savings;
  const savingsAwards = {};
  for (let weekId = 0; weekId < 41; weekId++) {
    const week = monday + weekId * 7 * DAY;
    const id = `gate-reward:gate:${week}:0`;
    const reward = { ...state.hunterXpRewards[lastId], id, date: dayOf(week),
      earnedAt: new Date(week).toISOString(), activityIds: [1, 2, 3].map(i => `workout:${weekId}:${i}`) };
    savingsAwards[id] = reward;
    savings = grantGateInventory(savings, reward, { rarity: 0.1, item: 0 });
  }
  assert.equal(coinBalance(savings), 20500);
  for (const item of hunterStoreCatalog) {
    const prior = coinBalance(savings);
    savings = purchaseStoreItem(savings, item.id, "2027-12-20T09:00:00.000Z");
    assert.equal(coinBalance(savings), prior - item.price);
    assert.equal(ownedItems(savings).get(item.id).length, 1);
    assert.equal(toggleInventoryItem(savings, item.id).equipped[item.category], item.id);
  }
  assert.equal(coinBalance(savings), 400);
  assert.equal(validHunterInventory(savings, savingsAwards), true);

  const bad = structuredClone(payload);
    bad.appState.hunterXpRewards[lastId].amount = invalid;
    await assert.rejects(encodeBackupData(bad, ""), /Hunter XP ledger/);
    await assert.rejects(restoreBackup(bad, "guest"), /Hunter XP ledger/);
  }
  const bad = structuredClone(payload);
  bad.appState.progressionRewards[lastId].skillXp.flex = 0;
  assert.throws(() => readSavedState(JSON.stringify(bad.appState)), /special quest rewards/);
  await assert.rejects(restoreBackup(bad, "guest"), /special quest rewards/);
  delete bad.appState.progressionRewards[lastId];
  await assert.rejects(encodeBackupData(bad, ""), /special quest rewards/);

  // Missing gate clear reward repair when valid completed stage evidence exists, without duplication.
  const missed = structuredClone(clearedS);
  delete missed.hunterXpRewards[sId];
  delete missed.progressionRewards[sId];
  delete missed.hunterInventory;
  missed.level = 14;
  missed.xp = 550;
  const repaired = repairMissingGateRewards(missed, { rarity: 0.5, item: 0 });
  assert.equal(repaired.hunterXpRewards[sId].amount, 250);
  assert.equal(repaired.level, 15);
  assert.equal(coinBalance(repaired.hunterInventory), 250);
  assert.equal(repairMissingGateRewards(repaired, { rarity: 0.5, item: 0 }), repaired);
  console.log("S-Rank and Legendary budgets, daily cap, assigned-week rollover, promotions, duplicate protection, encrypted receipts, malformed values, coin and chest grants, duplicate quantities, equip state, malformed Inventory, Stage A/B compatibility, Store debits and titles passed.");
} finally {
  await server.close();
}
