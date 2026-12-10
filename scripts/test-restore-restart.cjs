// Run against a local production preview. Playwright creates an isolated browser context.
const assert = require("node:assert/strict");

async function seedInterruptedRestore() {
  const key = "leveluplife.v1";
  const core = { ...JSON.parse(localStorage.getItem(key)), level: 18, xp: 75 };
  const raw = JSON.stringify(core, null, 1);
  const id = crypto.randomUUID();
  const row = { id, kind: "measurement", value: { id, unit: "kg", weight: 75, measured_at: new Date().toISOString() } };
  const before = {
    scope: "guest", appState: core, body: null, nutrition: null, studio: null,
    photosIncluded: true, mirrorRows: [row], preferences: { guest: null, demoGender: null, mirrorOptIn: null },
  };
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("questfit-backup-recovery", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("snapshots");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction("snapshots", "readwrite");
      tx.objectStore("snapshots").put({
        id, createdAt: new Date().toISOString(), data: before,
        original: [raw, null, null, null, null, null, null],
      }, "guest");
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }

  localStorage.setItem("questfit.backup.pendingRestore", JSON.stringify({ scope: "guest", id, photosIncluded: true }));
  localStorage.setItem(key, JSON.stringify({ ...core, xp: 300 }));
  localStorage.setItem("questfit.body.v1.guest", JSON.stringify({ custom: [], measures: [] }));
  return { raw, id };
}

async function readRestoredMeasurement(id) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open("questfit-progress-mirror", 1);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const req = db.transaction("entries").objectStore("entries").get(id);
      req.onsuccess = () => resolve(req.result?.value.weight);
      req.onerror = () => reject(req.error);
    });
  } finally { db.close(); }
}

async function test() {
  const { chromium } = require("playwright-core");
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    await page.goto(new URL("/auth", process.env.PREVIEW_URL).href);
    await page.waitForFunction(() => localStorage.getItem("leveluplife.v1") !== null);
    const before = await page.evaluate(seedInterruptedRestore);
    await page.reload({ waitUntil: "commit" });
    await page.waitForFunction(raw => localStorage.getItem("questfit.backup.pendingRestore") === null &&
      localStorage.getItem("leveluplife.v1") === raw, before.raw);
    await page.getByRole("button", { name: "Continue as guest", exact: true }).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem("questfit.body.v1.guest")), null);
    assert.equal(await page.evaluate(readRestoredMeasurement, before.id), 75);
    console.log("Restart recovered the original profile bytes and Mirror measurement.");
  } finally { await browser.close(); }
}

module.exports = { seedInterruptedRestore, readRestoredMeasurement };
if (require.main === module) test().catch(error => { console.error(error); process.exitCode = 1; });
