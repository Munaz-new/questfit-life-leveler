import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } });

try {
  const voiceMod = await server.ssrLoadModule("/src/lib/leveluplife/visionVoiceCoach.ts");
  const savedStateMod = await server.ssrLoadModule("/src/lib/leveluplife/savedState.ts");

  // 1. Default preferences: disabled until user explicitly opts in; balanced frequency default
  assert.equal(voiceMod.DEFAULT_VOICE_COACH_PREFS.enabled, false);
  assert.equal(voiceMod.DEFAULT_VOICE_COACH_PREFS.frequency, "balanced");
  assert.equal(voiceMod.DEFAULT_VOICE_COACH_PREFS.rate, 1.0);
  assert.equal(voiceMod.DEFAULT_VOICE_COACH_PREFS.volume, 0.9);

  const normalized = voiceMod.normalizeVoiceCoachPrefs({
    enabled: true,
    rate: 4.5,
    volume: -1,
    frequency: "unknown",
    repAnnouncements: false,
  });
  assert.equal(normalized.enabled, true);
  assert.equal(normalized.rate, 1.35);
  assert.equal(normalized.volume, 0.1);
  assert.equal(normalized.frequency, "balanced");
  assert.equal(normalized.repAnnouncements, false);
  assert.equal(normalized.techniqueFeedback, true);

  // 2. Offline voice probe rules: reject network-only voices cleanly
  const origWindow = globalThis.window;
  try {
    // Case A: Only remote network voices exposed by Web Speech API -> NOT available offline
    globalThis.window = {
      speechSynthesis: {
        getVoices: () => [
          { name: "Google US English", lang: "en-US", localService: false },
        ],
      },
    };
    const remoteOnly = voiceMod.probeOfflineSpeechSupport();
    assert.equal(remoteOnly.available, false);
    assert.equal(remoteOnly.engine, "none");

    // Case B: Local offline voice present -> available via web-speech-local
    globalThis.window = {
      speechSynthesis: {
        getVoices: () => [
          { name: "Remote Cloud Voice", lang: "en-US", localService: false },
          { name: "Local English Offline", lang: "en-US", localService: true },
        ],
      },
    };
    const localWeb = voiceMod.probeOfflineSpeechSupport();
    assert.equal(localWeb.available, true);
    assert.equal(localWeb.engine, "web-speech-local");
    assert.equal(localWeb.voiceName, "Local English Offline");

    // Case C: Android native TTS bridge prioritized over browser synthesis
    globalThis.window = {
      QuestFitSpeech: {
        getStatusJson: () => JSON.stringify({ available: true, voiceName: "en-us-x-sfg-local", reason: "Android offline TTS ready" }),
      },
      speechSynthesis: {
        getVoices: () => [{ name: "Ignored", lang: "en-US", localService: true }],
      },
    };
    const androidLocal = voiceMod.probeOfflineSpeechSupport();
    assert.equal(androidLocal.available, true);
    assert.equal(androidLocal.engine, "android-tts");
  } finally {
    globalThis.window = origWindow;
  }

  // 3. Simulated transport testing queue, deduplication, priority, interruption, context invalidation, modes
  let nowMs = 10_000;
  const spokenLog = [];
  let stopCount = 0;
  let activeEndCb = null;

  const mockTransport = {
    engine: "android-tts",
    probe: () => ({ available: true, engine: "android-tts", reason: "Mock offline TTS" }),
    speak(text, opts) {
      spokenLog.push({ text, rate: opts.rate, volume: opts.volume, at: nowMs });
      activeEndCb = opts.onEnd;
    },
    stop() {
      stopCount += 1;
      activeEndCb = null;
    },
  };
  const finishSpeech = () => {
    const cb = activeEndCb;
    activeEndCb = null;
    cb?.();
  };

  const coach = voiceMod.createVoiceCoachController(mockTransport, () => nowMs);
  coach.setContext("move:0:push-bw:1");

  // Voice Coach disabled initially -> speaks zero utterances
  coach.announcePrep("Push-Up", "3 x 10");
  assert.equal(spokenLog.length, 0, "Disabled coach must never speak");

  // Enable Balanced mode with speed & volume config
  coach.updateConfig({ ...voiceMod.DEFAULT_VOICE_COACH_PREFS, enabled: true, rate: 1.15, volume: 0.7 }, "hunter");
  coach.announcePrep("Push-Up", "3 x 10");
  assert.equal(spokenLog.length, 1);
  assert.equal(spokenLog[0].rate, 1.15);
  assert.equal(spokenLog[0].volume, 0.7);
  assert.match(spokenLog[0].text, /Prepare for Push-Up/);
  finishSpeech();

  // Unreliable landmarks NEVER trigger technique speech even with severity "adjust"
  const unreliableObs = {
    severity: "adjust",
    cue: "Keep your hips level",
    detail: "Brace midsection",
    cueCode: "keep_hips_level_sag",
    viewAngle: "side",
    phase: "bottom",
    reliable: false,
  };
  coach.processFormAndReps(unreliableObs, 1, 10);
  // Wait >= 1200ms in insufficient tracking -> emits positioning guidance cleanly
  nowMs += 1500;
  coach.processFormAndReps({ ...unreliableObs, severity: "insufficient", cue: "Move fully into the camera frame", cueCode: "move_into_frame" }, 1, 10);
  assert.equal(spokenLog.length, 2);
  assert.equal(spokenLog[1].text, "Move fully into the camera frame");
  finishSpeech();

  // Reliable form adjustment speaks & cooldown suppresses rapid duplicates
  const hipSagObs = {
    severity: "adjust",
    cue: "Keep your hips level",
    detail: "Brace gently through your midsection.",
    cueCode: "keep_hips_level_sag",
    viewAngle: "side",
    phase: "bottom",
    reliable: true,
  };
  nowMs += 1000;
  coach.processFormAndReps(hipSagObs, 2, 10);
  assert.equal(spokenLog.length, 3);
  assert.match(spokenLog[2].text, /Keep your hips level/);
  finishSpeech();

  // Identical cue inside 7s cooldown -> suppressed cleanly
  nowMs += 2000;
  coach.processFormAndReps(hipSagObs, 3, 10);
  assert.equal(spokenLog.length, 3);

  // Interruptible low-priority encouragement interrupted by higher-priority technique cue
  const goodObs = { ...hipSagObs, severity: "good", cue: "Good alignment", cueCode: "good_alignment" };
  nowMs += 8000;
  coach.processFormAndReps(goodObs, 4, 10); // Low-priority encouragement starts speaking
  assert.equal(spokenLog.length, 4);
  const stopsBefore = stopCount;
  // Urgent form adjustment interrupts active encouragement immediately
  coach.processFormAndReps(hipSagObs, 4, 10);
  assert.ok(stopCount > stopsBefore, "Technique adjustment must interrupt lower-priority encouragement");
  assert.equal(spokenLog.length, 5);
  finishSpeech();

  // Rep milestones in Balanced: halfway (5 of 10), 2 remaining (8 of 10), target (10 of 10)
  nowMs += 500;
  coach.processFormAndReps(goodObs, 5, 10);
  assert.match(spokenLog[spokenLog.length - 1].text, /Halfway there — 5 reps/);
  finishSpeech();
  coach.processFormAndReps(goodObs, 5, 10); // duplicate rep 5 blocked
  assert.equal(spokenLog.length, 6);

  coach.processFormAndReps(goodObs, 8, 10);
  assert.match(spokenLog[spokenLog.length - 1].text, /2 reps remaining/);
  finishSpeech();

  coach.processFormAndReps(goodObs, 10, 10);
  assert.match(spokenLog[spokenLog.length - 1].text, /10 reps reached/);
  finishSpeech();

  // Minimal frequency suppresses halfway/encouragement and keeps rest + target milestones
  assert.equal(voiceMod.computeRepMilestoneSpeech(5, 10, "minimal", "zen"), null);
  assert.match(voiceMod.computeRepMilestoneSpeech(10, 10, "minimal", "zen")?.text ?? "", /10 reps reached/);
  assert.match(voiceMod.computeRepMilestoneSpeech(3, 10, "detailed", "scientist")?.text ?? "", /3 reps, 7 left/);

  // Changing exercise clears stale queued cues & stops speaking immediately
  coach.announceRest(60, "Bodyweight Squat"); // queued / active in old context
  const stopsPriorContext = stopCount;
  coach.setContext("rest:0");
  assert.ok(stopCount > stopsPriorContext, "Context change stops speech and clears stale queue");
  coach.announceRest(60, "Bodyweight Squat");
  assert.match(spokenLog[spokenLog.length - 1].text, /Rest for 60 seconds\. Next exercise: Bodyweight Squat/);
  finishSpeech();
  coach.announceRestCountdown(10, "Bodyweight Squat");
  assert.match(spokenLog[spokenLog.length - 1].text, /10 seconds left\. Get ready for Bodyweight Squat/);
  finishSpeech();

  // Turning off / stopping clears active audio cleanly
  const stopsBeforeDisable = stopCount;
  coach.updateConfig({ ...voiceMod.DEFAULT_VOICE_COACH_PREFS, enabled: false }, "hunter");
  assert.ok(stopCount > stopsBeforeDisable);

  // 4. All 6 motivation modes produce distinct, supportive phrases
  const seenSetDone = new Set();
  for (const mode of ["hunter", "hero", "zen", "scientist", "story", "discipline"]) {
    const phrase = voiceMod.phraseForMode(mode, "setDone");
    assert.ok(phrase.length > 10);
    assert.ok(!/stupid|pathetic|worthless|weak/i.test(phrase), "Must remain respectful");
    seenSetDone.add(phrase);
  }
  assert.equal(seenSetDone.size, 6, "All 6 motivation modes have unique phrasing");

  // 5. Persistence round-trip through savedState
  const savedPayload = JSON.stringify({
    ...savedStateMod.initialState,
    onboarded: false,
    voiceCoach: { ...voiceMod.DEFAULT_VOICE_COACH_PREFS, enabled: true, frequency: "detailed", rate: 1.2 },
  });
  const loaded = savedStateMod.readSavedState(savedPayload);
  assert.equal(loaded.voiceCoach?.enabled, true);
  assert.equal(loaded.voiceCoach?.frequency, "detailed");
  assert.equal(loaded.voiceCoach?.rate, 1.2);

  console.log("PASS: test-vision-voice-coach (offline probe, queue/priority/dedupe, 6 modes, milestones, rest countdown, lifecycle & persistence)");
} finally {
  await server.close();
}
