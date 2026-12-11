import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createServer } from "vite";

const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } });
try {
  const vision = await server.ssrLoadModule("/src/lib/leveluplife/visionPose.ts");

  assert.equal(vision.VISION_WASM_ROOT, "/vision/wasm");
  assert.equal(vision.POSE_LANDMARKER_LITE_MODEL_PATH, "/vision/models/pose_landmarker_lite.task");
  assert.ok(!vision.VISION_WASM_ROOT.startsWith("http"));
  assert.ok(!vision.POSE_LANDMARKER_LITE_MODEL_PATH.startsWith("http"));

  for (const rel of [
    "public/vision/LICENSE.txt",
    "public/vision/models/pose_landmarker_lite.task",
    "public/vision/wasm/vision_wasm_internal.js",
    "public/vision/wasm/vision_wasm_internal.wasm",
    "public/vision/wasm/vision_wasm_nosimd_internal.js",
    "public/vision/wasm/vision_wasm_nosimd_internal.wasm",
  ]) {
    const stat = fs.statSync(path.join(process.cwd(), rel));
    assert.ok(stat.size > 0, `${rel} must exist and be non-empty`);
  }

  // Video-only camera constraints: never request microphone audio.
  for (const facing of ["user", "environment"]) {
    const c = vision.buildVideoOnlyConstraints(facing);
    assert.equal(c.audio, false);
    assert.equal(c.video.facingMode.ideal, facing);
  }

  // Track cleanup test
  let stopped = 0;
  const mockStream = {
    getTracks: () => [
      { stop: () => { stopped += 1; } },
      { stop: () => { throw new Error("already stopped"); } },
    ],
  };
  assert.equal(vision.stopCameraStream(mockStream), 1);
  assert.equal(stopped, 1);

  // Camera error classification
  assert.equal(vision.classifyCameraError({ name: "NotAllowedError" }).kind, "denied");
  assert.equal(vision.classifyCameraError({ name: "NotFoundError" }).kind, "unavailable");
  assert.equal(vision.classifyCameraError({ name: "NotReadableError" }).kind, "in_use");

  // Framing guidance heuristics
  assert.equal(vision.analyzePoseFraming([]).status, "searching");

  const mkPoints = (coords) => {
    const arr = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.1 }));
    for (const [idx, p] of Object.entries(coords)) {
      arr[Number(idx)] = { x: p.x, y: p.y, z: 0, visibility: p.v ?? 0.95 };
    }
    return arr;
  };

  // Ready full-body framing
  const ready = vision.analyzePoseFraming(mkPoints({
    0: { x: 0.5, y: 0.14 },
    11: { x: 0.56, y: 0.28 },
    12: { x: 0.44, y: 0.28 },
    13: { x: 0.6, y: 0.4 },
    14: { x: 0.4, y: 0.4 },
    15: { x: 0.62, y: 0.5 },
    16: { x: 0.38, y: 0.5 },
    23: { x: 0.55, y: 0.52 },
    24: { x: 0.45, y: 0.52 },
    25: { x: 0.55, y: 0.7 },
    26: { x: 0.45, y: 0.7 },
    27: { x: 0.55, y: 0.88 },
    28: { x: 0.45, y: 0.88 },
  }));
  assert.equal(ready.status, "ready");
  assert.ok(ready.visibleKeypoints >= 11);

  // Partial upper body only
  const partial = vision.analyzePoseFraming(mkPoints({
    0: { x: 0.5, y: 0.2 },
    11: { x: 0.58, y: 0.38 },
    12: { x: 0.42, y: 0.38 },
    13: { x: 0.62, y: 0.55 },
    14: { x: 0.38, y: 0.55 },
    23: { x: 0.56, y: 0.75 },
    24: { x: 0.44, y: 0.75 },
  }));
  assert.equal(partial.status, "partial");

  // Clipped edge
  const clipped = vision.analyzePoseFraming(mkPoints({
    0: { x: 0.5, y: 0.02 },
    11: { x: 0.58, y: 0.25 },
    12: { x: 0.42, y: 0.25 },
    23: { x: 0.56, y: 0.55 },
    24: { x: 0.44, y: 0.55 },
    27: { x: 0.56, y: 0.88 },
    28: { x: 0.44, y: 0.88 },
  }));
  assert.equal(clipped.status, "adjust");

  // Stage B: throttled inference interval + anti-false-rep hysteresis state machine
  assert.ok(vision.DEFAULT_INFERENCE_INTERVAL_MS >= 80, "Inference interval must throttle FPS to save battery/thermals");
  assert.equal(ready.confidence, "high");

  const motion = await server.ssrLoadModule("/src/lib/leveluplife/visionMotion.ts");
  assert.equal(motion.movementKindForExercise("push-bw"), "push");
  assert.equal(motion.movementKindForExercise("squat-bw"), "squat");
  assert.equal(motion.movementKindForExercise("lunge-bw"), "lunge");
  assert.equal(motion.movementKindForExercise("lunge-bw", "squat"), "lunge");
  assert.equal(motion.movementKindForExercise("pull-towel-row"), "row");
  assert.equal(motion.movementKindForExercise("pull-db-row", "pull"), "row");
  assert.equal(motion.movementKindForExercise("pull-scap", "pull"), "manual");
  assert.equal(motion.movementKindForExercise("questfit-self-resisted-curl", "pull"), "manual");
  assert.equal(motion.movementKindForExercise("arm_curl_db", "pull"), "manual");
  assert.equal(motion.movementKindForExercise("gym-bench-press", "push"), "manual");
  assert.equal(motion.movementKindForExercise("gym-band-chest-fly", "push"), "manual");
  assert.equal(motion.movementKindForExercise("gym-leg-extension", "squat"), "manual");
  assert.equal(motion.movementKindForExercise("gym-smith-upright-row", "push"), "manual");
  assert.equal(motion.movementKindForExercise("core-side", "core"), "manual");
  assert.equal(motion.movementKindForExercise("core-plank"), "plank");
  assert.equal(motion.movementKindForExercise("cardio-walk"), "manual");
  assert.equal(motion.movementKindForExercise("mob-catcow"), "manual");

  // Helper to synthesize a clear left-side squat frame at arbitrary knee flexion angle.
  const mkSquat = (kneeAngleDeg) => {
    const rad = (kneeAngleDeg * Math.PI) / 180;
    // hip at (0.5, 0.45), knee at (0.5, 0.65), shin length 0.2 -> ankle computed by exterior angle
    const thighDx = 0;
    const thighDy = -0.2; // vector from knee -> hip
    const rotX = thighDx * Math.cos(rad) - thighDy * Math.sin(rad);
    const rotY = thighDx * Math.sin(rad) + thighDy * Math.cos(rad);
    return mkPoints({
      0: { x: 0.5, y: 0.16 },
      11: { x: 0.5, y: 0.28 },
      12: { x: 0.46, y: 0.28 },
      23: { x: 0.5, y: 0.45 },
      24: { x: 0.46, y: 0.45 },
      25: { x: 0.5, y: 0.65 },
      26: { x: 0.46, y: 0.65 },
      27: { x: 0.5 + rotX, y: 0.65 + rotY },
      28: { x: 0.46 + rotX, y: 0.65 + rotY },
    });
  };

  const squatTracker = motion.createMotionTracker("squat-bw", "squat");
  // 1) Walking into camera already bent (100 deg -> 175 deg): MUST NOT count false rep!
  let snap = squatTracker.processFrame(mkSquat(100), 100);
  snap = squatTracker.processFrame(mkSquat(100), 200);
  snap = squatTracker.processFrame(mkSquat(175), 300);
  assert.equal(snap.reps, 0, "Entering frame bent and standing up must not count a false rep");

  // 2) Calibrate stably in top lockout (>= 450 ms and >= 4 frames once smoothed into standing range)
  for (const t of [400, 520, 640, 760, 880, 1000, 1120]) {
    snap = squatTracker.processFrame(mkSquat(175), t);
  }
  assert.equal(snap.armed, true);
  assert.equal(snap.stage, "ready");
  assert.equal(snap.reps, 0);

  // 3) Perform 1 realistic 10 Hz squat rep (descend, hold bottom >= 120ms, return to lockout)
  for (const [deg, t] of [
    [135, 1240],
    [100, 1360],
    [92, 1480],
    [92, 1600],
    [95, 1720],
    [135, 1840],
    [172, 1960],
    [175, 2080],
    [175, 2200],
  ]) {
    snap = squatTracker.processFrame(mkSquat(deg), t);
  }
  assert.equal(snap.reps, 1, "Complete settled squat rep must increment count to 1");

  // 4) Dropping out of camera mid-squat (> 450 ms lost) then walking back in must NOT count a phantom rep!
  for (const [deg, t] of [[100, 2600], [92, 2720], [92, 2840], [92, 2960]]) {
    snap = squatTracker.processFrame(mkSquat(deg), t);
  }
  snap = squatTracker.processFrame([], 3500); // Lost frame for >450ms -> disarms
  assert.equal(snap.armed, false);
  snap = squatTracker.processFrame(mkSquat(175), 3600);
  assert.equal(snap.reps, 1, "Walking out mid-rep and walking back in must NOT count a false rep");

  // 5) Plank horizontal hold verification
  const plankTracker = motion.createMotionTracker("core-plank", "core");
  const alignedPlank = plankTracker.processFrame(mkPoints({
    0: { x: 0.25, y: 0.56 },
    11: { x: 0.34, y: 0.6 },
    12: { x: 0.34, y: 0.61 },
    23: { x: 0.56, y: 0.6 },
    24: { x: 0.56, y: 0.61 },
    27: { x: 0.78, y: 0.61 },
    28: { x: 0.78, y: 0.62 },
  }), 100);
  assert.equal(alignedPlank.kind, "plank");
  assert.equal(alignedPlank.holdAligned, true);
  assert.equal(alignedPlank.reps, 0);

  // 6) Helper for upper-body elbow flexion (Push-Up & Row)
  const mkElbow = (deg) => {
    const rad = (deg * Math.PI) / 180;
    const upperDx = 0;
    const upperDy = -0.18;
    const fx = upperDx * Math.cos(rad) - upperDy * Math.sin(rad);
    const fy = upperDx * Math.sin(rad) + upperDy * Math.cos(rad);
    return mkPoints({
      0: { x: 0.35, y: 0.25 },
      11: { x: 0.45, y: 0.3 },
      12: { x: 0.45, y: 0.32 },
      13: { x: 0.45, y: 0.48 },
      14: { x: 0.45, y: 0.49 },
      15: { x: 0.45 + fx, y: 0.48 + fy },
      16: { x: 0.45 + fx, y: 0.49 + fy },
      23: { x: 0.65, y: 0.45 },
      24: { x: 0.65, y: 0.46 },
    });
  };

  for (const [id, pattern, lockDeg, bottomDeg] of [
    ["push-bw", "push", 170, 92],
    ["pull-towel-row", "pull", 168, 88],
  ]) {
    const tkr = motion.createMotionTracker(id, pattern);
    let r = tkr.processFrame(mkElbow(lockDeg), 100);
    for (const t of [220, 340, 460, 580, 700]) r = tkr.processFrame(mkElbow(lockDeg), t);
    assert.equal(r.armed, true, `${id} failed to arm in top lockout`);
    for (const [a, t] of [[128, 820], [bottomDeg, 940], [bottomDeg, 1060], [bottomDeg, 1180], [130, 1300], [lockDeg, 1420], [lockDeg, 1540], [lockDeg, 1660]]) {
      r = tkr.processFrame(mkElbow(a), t);
    }
    assert.equal(r.reps, 1, `${id} should count 1 calibrated rep`);
    tkr.reset();
    assert.equal(tkr.processFrame(undefined, 0).reps, 0, `${id} reset must clear reps to 0`);
  }

  // 7) Reverse lunge alternating left & right legs
  const mkLungeLegs = (leftKneeDeg, rightKneeDeg) => {
    const legVec = (deg, kneeX, kneeY) => {
      const rad = (deg * Math.PI) / 180;
      const dx = 0;
      const dy = -0.2;
      return {
        x: kneeX + (dx * Math.cos(rad) - dy * Math.sin(rad)),
        y: kneeY + (dx * Math.sin(rad) + dy * Math.cos(rad)),
      };
    };
    const la = legVec(leftKneeDeg, 0.52, 0.65);
    const ra = legVec(rightKneeDeg, 0.44, 0.65);
    return mkPoints({
      0: { x: 0.48, y: 0.16 },
      11: { x: 0.52, y: 0.28 },
      12: { x: 0.44, y: 0.28 },
      23: { x: 0.52, y: 0.45 },
      24: { x: 0.44, y: 0.45 },
      25: { x: 0.52, y: 0.65 },
      26: { x: 0.44, y: 0.65 },
      27: la,
      28: ra,
    });
  };
  const lungeTracker = motion.createMotionTracker("lunge-bw", "lunge");
  let lr = lungeTracker.processFrame(mkLungeLegs(174, 174), 100);
  for (const t of [220, 340, 460, 580, 700]) lr = lungeTracker.processFrame(mkLungeLegs(174, 174), t);
  assert.equal(lr.armed, true);
  // Left leg reverse lunge rep
  for (const [l, r, t] of [[95, 165, 820], [92, 165, 940], [92, 165, 1060], [135, 170, 1180], [174, 174, 1300], [174, 174, 1420], [174, 174, 1540]]) {
    lr = lungeTracker.processFrame(mkLungeLegs(l, r), t);
  }
  assert.equal(lr.reps, 1, "Left-leg reverse lunge should count rep 1");
  // Right leg reverse lunge rep
  for (const [l, r, t] of [[165, 95, 2200], [165, 92, 2320], [165, 92, 2440], [170, 135, 2560], [174, 174, 2680], [174, 174, 2800], [174, 174, 2920]]) {
    lr = lungeTracker.processFrame(mkLungeLegs(l, r), t);
  }
  assert.equal(lr.reps, 2, "Right-leg reverse lunge should count rep 2");

  // 8) Bicep curl fallback returns manual with 0 reps
  const curlTracker = motion.createMotionTracker("questfit-self-resisted-curl", "pull");
  assert.equal(curlTracker.kind, "manual");
  assert.equal(curlTracker.processFrame(mkElbow(90), 500).reps, 0);

  // Android security & manifest assertions
  const manifest = fs.readFileSync(path.join(process.cwd(), "android/AndroidManifest.xml"), "utf8");
  assert.match(manifest, /android\.permission\.CAMERA/);
  assert.doesNotMatch(manifest, /RECORD_AUDIO|MODIFY_AUDIO_SETTINGS/);

  const activity = fs.readFileSync(path.join(process.cwd(), "android/src/app/questfit/mobile/QuestFitActivity.java"), "utf8");
  assert.match(activity, /onPermissionRequest/);
  assert.match(activity, /onPermissionRequestCanceled/);
  assert.match(activity, /onRequestPermissionsResult/);
  assert.match(activity, /HOST\.equals\(origin\.getAuthority\(\)\)/);
  assert.match(activity, /RESOURCE_VIDEO_CAPTURE/);
  assert.doesNotMatch(activity, /RESOURCE_AUDIO_CAPTURE/);
  assert.match(activity, /setAllowFileAccess\(false\)/);
  assert.match(activity, /setAllowContentAccess\(false\)/);
  assert.match(activity, /MIXED_CONTENT_NEVER_ALLOW/);
  assert.match(activity, /path\.startsWith\("\/vision\/"\)/);
  assert.match(activity, /questfit-app-background/);
  assert.match(activity, /onPause\(\)/);
  assert.match(activity, /onDestroy\(\)/);

  console.log("AI Vision Stage A & Stage B unit, offline bundle, anti-false-rep, and Android security policy checks passed.");
} finally {
  await server.close();
}
