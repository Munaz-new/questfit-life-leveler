import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } });

function mkPoints(coords, defaultVis = 0.96) {
  const arr = Array.from({ length: 33 }, (_, i) => ({
    x: i % 2 === 1 ? 0.42 : 0.58,
    y: 0.5,
    z: 0,
    visibility: 0.2,
  }));
  for (const [idx, p] of Object.entries(coords)) {
    arr[Number(idx)] = { x: p.x, y: p.y, z: p.z ?? 0, visibility: p.v ?? defaultVis };
  }
  return arr;
}

// Side-view horizontal push-up / plank skeleton with optional hipYOffset (>0 = sag, <0 = pike) and elbow flex.
function mkSidePushOrPlank({ elbowDeg = 168, hipOffset = 0, scale = 1, vis = 0.96, frontWidth = 0.04 } = {}) {
  const sx = 0.24;
  const sy = 0.52;
  const ax = sx + 0.54 * scale;
  const ay = 0.58;
  const hx = sx + 0.28 * scale;
  const hy = (sy + ay) / 2 + hipOffset * scale;
  const kx = sx + 0.42 * scale;
  const ky = (sy + ay) / 2 + 0.02 + hipOffset * 0.45 * scale;
  // Compute exact interior angle at elbow (shoulder -> elbow -> wrist = elbowDeg)
  const upperLen = 0.12 * scale;
  const foreLen = 0.12 * scale;
  const halfFlexRad = ((180 - elbowDeg) / 2) * (Math.PI / 180);
  const ex = sx + Math.sin(halfFlexRad) * upperLen;
  const ey = sy + Math.cos(halfFlexRad) * upperLen;
  const wx = sx;
  const wy = ey + Math.cos(halfFlexRad) * foreLen;

  return mkPoints(
    {
      0: { x: sx - 0.05 * scale, y: sy - 0.03 * scale, v: vis },
      11: { x: sx, y: sy, v: vis },
      12: { x: sx + frontWidth, y: sy + 0.01, v: vis * 0.9 },
      13: { x: ex, y: ey, v: vis },
      14: { x: ex + frontWidth * 0.5, y: ey + 0.01, v: vis * 0.9 },
      15: { x: wx, y: wy, v: vis },
      16: { x: wx + frontWidth * 0.5, y: wy + 0.01, v: vis * 0.9 },
      23: { x: hx, y: hy, v: vis },
      24: { x: hx + frontWidth, y: hy + 0.01, v: vis * 0.9 },
      25: { x: kx, y: ky, v: vis },
      26: { x: kx + frontWidth, y: ky + 0.01, v: vis * 0.9 },
      27: { x: ax, y: ay, v: vis },
      28: { x: ax + frontWidth, y: ay, v: vis * 0.9 },
    },
    vis,
  );
}

// Standing / squatting side-view skeleton with proportional thigh/shin/torso scaling.
function mkSideSquat({ kneeBend = 0, leanDeg = 12, scale = 1, vis = 0.96 } = {}) {
  const hipX = 0.54;
  const hipBaseY = 0.5 - 0.04 * (scale - 1);
  const ankleY = hipBaseY + 0.36 * scale;
  const hipY = hipBaseY + kneeBend * 0.12 * scale;
  const torsoLen = 0.24 * scale;
  const leanRad = (leanDeg * Math.PI) / 180;
  const shX = hipX - Math.sin(leanRad) * torsoLen;
  const shY = hipY - Math.cos(leanRad) * torsoLen;
  const kneeX = hipX - (0.02 + kneeBend * 0.14) * scale;
  const kneeY = hipY + (0.18 - kneeBend * 0.11) * scale;
  const ankleX = hipX - 0.015 * scale;
  return mkPoints(
    {
      0: { x: shX, y: shY - 0.06 * scale, v: vis },
      11: { x: shX, y: shY, v: vis },
      12: { x: shX + 0.03, y: shY, v: vis * 0.85 },
      13: { x: shX - 0.04, y: shY + 0.1 * scale, v: vis },
      15: { x: shX - 0.08, y: shY + 0.17 * scale, v: vis },
      23: { x: hipX, y: hipY, v: vis },
      24: { x: hipX + 0.03, y: hipY, v: vis * 0.85 },
      25: { x: kneeX, y: kneeY, v: vis },
      26: { x: kneeX + 0.03, y: kneeY, v: vis * 0.85 },
      27: { x: ankleX, y: ankleY, v: vis },
      28: { x: ankleX + 0.03, y: ankleY, v: vis * 0.85 },
    },
    vis,
  );
}

// Frontal squat skeleton for knee valgus vs clean knee tracking.
function mkFrontSquat({ flexed = false, valgus = false, vis = 0.96 } = {}) {
  const yDrop = flexed ? 0.12 : 0;
  const kneeXDelta = valgus ? 0.045 : 0.12;
  return mkPoints(
    {
      0: { x: 0.5, y: 0.14 + yDrop, v: vis },
      11: { x: 0.39, y: 0.25 + yDrop, v: vis },
      12: { x: 0.61, y: 0.25 + yDrop, v: vis },
      13: { x: 0.35, y: 0.37 + yDrop, v: vis },
      14: { x: 0.65, y: 0.37 + yDrop, v: vis },
      15: { x: 0.35, y: 0.48 + yDrop, v: vis },
      16: { x: 0.65, y: 0.48 + yDrop, v: vis },
      23: { x: 0.41, y: 0.5 + yDrop, v: vis },
      24: { x: 0.59, y: 0.5 + yDrop, v: vis },
      25: { x: 0.5 - kneeXDelta, y: 0.69, v: vis },
      26: { x: 0.5 + kneeXDelta, y: 0.69, v: vis },
      27: { x: 0.38, y: 0.88, v: vis },
      28: { x: 0.62, y: 0.88, v: vis },
    },
    vis,
  );
}

function mkLunge({ side = "left", flexed = false, leanDeg = 10, vis = 0.96 } = {}) {
  const hipX = 0.52;
  const hipY = flexed ? 0.62 : 0.48;
  const torsoLen = 0.24;
  const leanRad = (leanDeg * Math.PI) / 180;
  const shX = hipX - Math.sin(leanRad) * torsoLen;
  const shY = hipY - Math.cos(leanRad) * torsoLen;
  const lKneeX = side === "left" && flexed ? 0.31 : 0.5;
  const lKneeY = side === "left" && flexed ? 0.68 : 0.68;
  const lAnkleX = side === "left" && flexed ? 0.34 : 0.51;
  const rKneeX = side === "right" && flexed ? 0.31 : 0.54;
  const rKneeY = side === "right" && flexed ? 0.68 : 0.69;
  const rAnkleX = side === "right" && flexed ? 0.34 : 0.55;

  return mkPoints(
    {
      0: { x: shX, y: shY - 0.06, v: vis },
      11: { x: shX, y: shY, v: vis },
      12: { x: shX + 0.04, y: shY, v: vis },
      13: { x: shX - 0.02, y: shY + 0.1, v: vis },
      15: { x: shX - 0.02, y: shY + 0.19, v: vis },
      23: { x: hipX, y: hipY, v: vis },
      24: { x: hipX + 0.04, y: hipY, v: vis },
      25: { x: lKneeX, y: lKneeY, v: vis },
      26: { x: rKneeX, y: rKneeY, v: vis },
      27: { x: lAnkleX, y: 0.89, v: vis },
      28: { x: rAnkleX, y: 0.89, v: vis },
    },
    vis,
  );
}

function mkRow({ leanDeg = 18, pulled = false, vis = 0.96 } = {}) {
  const hipX = 0.52;
  const hipY = 0.54;
  const torsoLen = 0.26;
  const rad = (leanDeg * Math.PI) / 180;
  const shX = hipX - Math.sin(rad) * torsoLen;
  const shY = hipY - Math.cos(rad) * torsoLen;
  const elbowX = pulled ? shX + 0.16 : shX - 0.04;
  const elbowY = pulled ? shY + 0.12 : shY + 0.16;
  const wristX = pulled ? shX + 0.08 : shX - 0.06;
  const wristY = pulled ? shY + 0.25 : shY + 0.31;
  return mkPoints(
    {
      0: { x: shX, y: shY - 0.07, v: vis },
      11: { x: shX, y: shY, v: vis },
      12: { x: shX + 0.04, y: shY, v: vis * 0.85 },
      13: { x: elbowX, y: elbowY, v: vis },
      14: { x: elbowX + 0.04, y: elbowY, v: vis * 0.85 },
      15: { x: wristX, y: wristY, v: vis },
      16: { x: wristX + 0.04, y: wristY, v: vis * 0.85 },
      23: { x: hipX, y: hipY, v: vis },
      24: { x: hipX + 0.04, y: hipY, v: vis * 0.85 },
      25: { x: 0.5, y: 0.72, v: vis },
      26: { x: 0.54, y: 0.72, v: vis * 0.85 },
      27: { x: 0.5, y: 0.9, v: vis },
      28: { x: 0.54, y: 0.9, v: vis * 0.85 },
    },
    vis,
  );
}

try {
  const poseMod = await server.ssrLoadModule("/src/lib/leveluplife/visionPose.ts");
  const motionMod = await server.ssrLoadModule("/src/lib/leveluplife/visionMotion.ts");
  const coachMod = await server.ssrLoadModule("/src/lib/leveluplife/visionFormCoach.ts");

  // 1. Adaptive inference throttling on slow Android WebViews
  assert.equal(poseMod.computeAdaptiveInferenceInterval(95, 18), 95);
  assert.equal(poseMod.computeAdaptiveInferenceInterval(95, 60), 132);
  assert.equal(poseMod.computeAdaptiveInferenceInterval(95, 150), 220);

  // 2. Push-ups: clean alignment + rep independence during sag cue
  {
    const tracker = motionMod.createMotionTracker("push-bw", "push");
    let t = 0;
    // Arming sequence in top pushup position
    for (let i = 0; i < 6; i++) {
      t += 120;
      const snap = tracker.processFrame(mkSidePushOrPlank({ elbowDeg: 170, hipOffset: 0 }), t);
      assert.equal(snap.formObservation.severity, "good");
    }
    // Lower cleanly
    for (let i = 0; i < 4; i++) {
      t += 120;
      tracker.processFrame(mkSidePushOrPlank({ elbowDeg: 85, hipOffset: 0 }), t);
    }
    // Raise cleanly -> 1 rep + good alignment
    let snap = tracker.processFrame(mkSidePushOrPlank({ elbowDeg: 170, hipOffset: 0 }), (t += 120));
    snap = tracker.processFrame(mkSidePushOrPlank({ elbowDeg: 170, hipOffset: 0 }), (t += 120));
    assert.equal(snap.reps, 1);
    assert.equal(snap.formObservation.severity, "good");

    // Persistent hip sag over >= 480ms -> adjust cue, BUT rep counting remains independent
    for (let i = 0; i < 6; i++) {
      t += 130;
      snap = tracker.processFrame(mkSidePushOrPlank({ elbowDeg: 85, hipOffset: 0.14 }), t);
    }
    assert.equal(snap.formObservation.severity, "adjust");
    assert.equal(snap.formObservation.cue, "Keep your hips level");

    // Lockout with sagging hip -> rep MUST still count cleanly!
    t += 130;
    snap = tracker.processFrame(mkSidePushOrPlank({ elbowDeg: 170, hipOffset: 0.14 }), t);
    t += 130;
    snap = tracker.processFrame(mkSidePushOrPlank({ elbowDeg: 170, hipOffset: 0.14 }), t);
    assert.equal(snap.reps, 2, "Form feedback must never block Stage B rep counting");

    // Hip pike (hips high) detection after cooldown
    t += 2400;
    for (let i = 0; i < 6; i++) {
      t += 130;
      snap = tracker.processFrame(mkSidePushOrPlank({ elbowDeg: 165, hipOffset: -0.15 }), t);
    }
    assert.equal(snap.formObservation.severity, "adjust");
    assert.equal(snap.formObservation.cue, "Keep your hips level");

    // Front camera perspective on horizontal push-up -> insufficient / try side view
    snap = tracker.processFrame(mkSidePushOrPlank({ elbowDeg: 165, frontWidth: 0.34 }), (t += 130));
    assert.equal(snap.formObservation.severity, "insufficient");
    assert.equal(snap.formObservation.cue, "Try a side-view camera position");

    // Standing upright during pushup -> suspended neutrally (never marked bad hip sag)
    snap = tracker.processFrame(mkSideSquat({ kneeBend: 0, leanDeg: 5 }), (t += 130));
    assert.equal(snap.formObservation.severity, "insufficient");
    assert.equal(snap.formObservation.reliable, false);
  }

  // 3. Bodyweight squats: clean proportions (tall vs compact), side lean, front knee valgus, single-frame noise immunity
  {
    for (const scale of [0.75, 1.35]) {
      const tracker = motionMod.createMotionTracker("squat-bw", "squat");
      let t = 0;
      for (let i = 0; i < 6; i++) {
        t += 120;
        const s = tracker.processFrame(mkSideSquat({ kneeBend: 0, leanDeg: 10, scale }), t);
        assert.equal(s.formObservation.severity, "good");
      }
      // 2 single noisy forward-lean frames MUST be ignored by persistence gate!
      for (let i = 0; i < 2; i++) {
        t += 100;
        const s = tracker.processFrame(mkSideSquat({ kneeBend: 0.9, leanDeg: 62, scale }), t);
        assert.equal(s.formObservation.severity, "good", "Noise from 1-2 frames must not trigger warning");
      }
      // Resume clean squat bottom & stand -> clean rep & good cue
      let snap;
      for (let i = 0; i < 4; i++) {
        t += 140;
        snap = tracker.processFrame(mkSideSquat({ kneeBend: 1.0, leanDeg: 18, scale }), t);
      }
      for (let i = 0; i < 5; i++) {
        t += 140;
        snap = tracker.processFrame(mkSideSquat({ kneeBend: 0, leanDeg: 10, scale }), t);
      }
      assert.equal(snap.reps, 1, `Scale ${scale} squat must still count cleanly`);
      assert.equal(snap.formObservation.severity, "good");
    }

    // Persistent excessive torso lean in squat
    const leanTracker = motionMod.createMotionTracker("squat-bw", "squat");
    let t = 0;
    for (let i = 0; i < 6; i++) {
      leanTracker.processFrame(mkSideSquat({ kneeBend: 0, leanDeg: 10 }), (t += 120));
    }
    let snap;
    for (let i = 0; i < 8; i++) {
      snap = leanTracker.processFrame(mkSideSquat({ kneeBend: 0.9, leanDeg: 58 }), (t += 120));
    }
    assert.equal(snap.formObservation.severity, "adjust");
    assert.equal(snap.formObservation.cue, "Adjust your torso position");

    // Frontal knee valgus check
    const frontTracker = motionMod.createMotionTracker("squat-bw", "squat");
    t = 0;
    for (let i = 0; i < 6; i++) {
      frontTracker.processFrame(mkFrontSquat({ flexed: false, valgus: false }), (t += 120));
    }
    for (let i = 0; i < 6; i++) {
      snap = frontTracker.processFrame(mkFrontSquat({ flexed: true, valgus: true }), (t += 120));
    }
    assert.equal(snap.formObservation.severity, "adjust");
    assert.equal(snap.formObservation.cue, "Keep knees tracking over toes");
  }

  // 4. Reverse lunges: left + right alternation + torso adjustment
  {
    const tracker = motionMod.createMotionTracker("lunge-bw", "lunge");
    let t = 0;
    for (let i = 0; i < 6; i++) {
      tracker.processFrame(mkLunge({ side: "left", flexed: false, leanDeg: 8 }), (t += 120));
    }
    for (const side of ["left", "right"]) {
      for (let i = 0; i < 5; i++) {
        tracker.processFrame(mkLunge({ side, flexed: true, leanDeg: 12 }), (t += 140));
      }
      for (let i = 0; i < 5; i++) {
        tracker.processFrame(mkLunge({ side, flexed: false, leanDeg: 8 }), (t += 140));
      }
    }
    let snap = tracker.processFrame(mkLunge({ side: "right", flexed: false, leanDeg: 8 }), (t += 140));
    assert.equal(snap.reps, 2, "Both left and right reverse lunges must count cleanly");
    assert.equal(snap.formObservation.severity, "good");

    t += 2300;
    for (let i = 0; i < 7; i++) {
      snap = tracker.processFrame(mkLunge({ side: "left", flexed: true, leanDeg: 46 }), (t += 130));
    }
    assert.equal(snap.formObservation.severity, "adjust");
    assert.equal(snap.formObservation.cue, "Adjust your torso position");
  }

  // 5. Towel & dumbbell rows: safety disclaimer, torso swing detection
  {
    const towelTracker = motionMod.createMotionTracker("pull-towel-row", "pull");
    const dbTracker = motionMod.createMotionTracker("pull-db-row", "pull");
    let t = 0;
    for (let i = 0; i < 6; i++) {
      t += 120;
      const ts = towelTracker.processFrame(mkRow({ leanDeg: 20, pulled: false }), t);
      const ds = dbTracker.processFrame(mkRow({ leanDeg: 20, pulled: false }), t);
      assert.match(ts.formObservation.safetyNote ?? "", /cannot inspect hardware safety/i);
      assert.ok(!(ds.formObservation.safetyNote ?? "").includes("towel"));
    }
    // Sustained torso swing (> 20 deg heave across pull) -> "Adjust your torso position"
    let snap;
    for (let i = 0; i < 5; i++) {
      t += 130;
      snap = dbTracker.processFrame(mkRow({ leanDeg: 45, pulled: false }), t);
    }
    for (let i = 0; i < 7; i++) {
      t += 130;
      snap = dbTracker.processFrame(mkRow({ leanDeg: 8, pulled: true }), t);
    }
    assert.equal(snap.formObservation.severity, "adjust");
    assert.equal(snap.formObservation.cue, "Adjust your torso position");
  }

  // 6. Plank: clean line vs hip sag vs pike
  {
    const tracker = motionMod.createMotionTracker("core-plank", "core");
    let t = 0;
    let snap = tracker.processFrame(mkSidePushOrPlank({ elbowDeg: 95, hipOffset: 0 }), (t += 120));
    assert.equal(snap.holdAligned, true);
    assert.equal(snap.formObservation.severity, "good");
    assert.equal(snap.reps, 0);

    for (let i = 0; i < 6; i++) {
      snap = tracker.processFrame(mkSidePushOrPlank({ elbowDeg: 95, hipOffset: 0.14 }), (t += 130));
    }
    assert.equal(snap.holdAligned, false);
    assert.equal(snap.formObservation.severity, "adjust");
    assert.equal(snap.formObservation.cue, "Keep your hips level");
  }

  // 7. Tracking loss & recovery, low confidence suspension, cooldown stability, fast speed, reset, manual curl & summary
  {
    const cooldownTracker = motionMod.createMotionTracker("squat-bw", "squat");
    let t = 0;
    for (let i = 0; i < 6; i++) {
      cooldownTracker.processFrame(mkSideSquat({ kneeBend: 0, leanDeg: 10 }), (t += 120));
    }
    let cueSnap;
    for (let i = 0; i < 8; i++) {
      cueSnap = cooldownTracker.processFrame(mkSideSquat({ kneeBend: 0.9, leanDeg: 58 }), (t += 120));
    }
    assert.equal(cueSnap.formObservation.cue, "Adjust your torso position");
    // Brief return (< 2200ms cooldown) must hold steady without rapid flicker between cues.
    const withinCooldown = cooldownTracker.processFrame(mkSideSquat({ kneeBend: 0.9, leanDeg: 15 }), (t += 400));
    assert.equal(withinCooldown.formObservation.cue, "Adjust your torso position");
    // After cooldown expires (> 2200ms) with clean posture, returns cleanly to "Good alignment".
    const afterCooldown = cooldownTracker.processFrame(mkSideSquat({ kneeBend: 0.9, leanDeg: 15 }), (t += 2000));
    assert.equal(afterCooldown.formObservation.cue, "Good alignment");

    // Fast rushing cadence test (> 270 deg/s sustained angular swing)
    const speedTracker = motionMod.createMotionTracker("push-bw", "push");
    t = 0;
    for (let i = 0; i < 6; i++) {
      speedTracker.processFrame(mkSidePushOrPlank({ elbowDeg: 170 }), (t += 120));
    }
    let speedSnap;
    const rushWave = [140, 100, 65, 105, 145, 175, 135, 95, 65, 105, 145];
    for (const deg of rushWave) {
      speedSnap = speedTracker.processFrame(mkSidePushOrPlank({ elbowDeg: deg }), (t += 75));
    }
    assert.equal(speedSnap.formObservation.severity, "adjust");
    assert.equal(speedSnap.formObservation.cue, "Maintain a controlled movement");

    const tracker = motionMod.createMotionTracker("squat-bw", "squat");
    t = 0;
    for (let i = 0; i < 6; i++) {
      tracker.processFrame(mkSideSquat({ kneeBend: 0, leanDeg: 10 }), (t += 120));
    }
    // Sudden low visibility -> suspended neutrally
    const lowVisSnap = tracker.processFrame(mkSideSquat({ kneeBend: 0.8, leanDeg: 60, vis: 0.2 }), (t += 120));
    assert.equal(lowVisSnap.formObservation.severity, "insufficient");
    assert.equal(lowVisSnap.formObservation.reliable, false);

    // Full drop > 600ms then clean return -> recovers cleanly
    tracker.processFrame(undefined, (t += 700));
    const recovered = tracker.processFrame(mkSideSquat({ kneeBend: 0, leanDeg: 10, vis: 0.96 }), (t += 140));
    assert.equal(recovered.formObservation.severity, "good");

    // Reset clears everything cleanly
    tracker.reset();
    const afterReset = tracker.processFrame(undefined, (t += 120));
    assert.equal(afterReset.reps, 0);
    assert.equal(afterReset.armed, false);

    // Manual bicep curl stays manual
    const curlTracker = motionMod.createMotionTracker("arm-db-curl", "pull");
    const curlSnap = curlTracker.processFrame(mkRow(), 100);
    assert.equal(curlSnap.kind, "manual");
    assert.equal(curlSnap.reps, 0);
    assert.equal(curlSnap.formObservation.reliable, false);

    // Session summary: sparse vs rich observations
    const emptyAcc = coachMod.createFormSessionAccumulator();
    for (let i = 0; i < 3; i++) {
      coachMod.recordFormObservation(emptyAcc, lowVisSnap.formObservation);
    }
    const sparseSummary = coachMod.buildSessionTechniqueSummary(emptyAcc, 0, 2);
    assert.equal(sparseSummary.enoughData, false);
    assert.equal(sparseSummary.topCue, "Not enough tracking data.");
    assert.equal(sparseSummary.coverageLabel, "Not enough tracking data.");

    const richAcc = coachMod.createFormSessionAccumulator();
    for (let i = 0; i < 10; i++) {
      coachMod.recordFormObservation(richAcc, recovered.formObservation);
    }
    const richSummary = coachMod.buildSessionTechniqueSummary(richAcc, 3, 3);
    assert.equal(richSummary.enoughData, true);
    assert.equal(richSummary.detectedReps, 3);
    assert.equal(richSummary.confirmedReps, 3);
    assert.equal(richSummary.topCue, "Good alignment");
    assert.equal(richSummary.trackingCoveragePct, 100);
  }

  console.log("PASS: test-vision-form-coach (push, squat, lunge, rows, plank, camera angles, noise, cooldown, recovery, proportions, summary)");
} finally {
  await server.close();
}
