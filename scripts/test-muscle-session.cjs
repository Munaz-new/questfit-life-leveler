const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox"] });
  const url = process.env.PREVIEW_URL;
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(url + "/auth");
    await page.getByRole("button",{name:"Continue as guest",exact:true}).click();
    for (let n = 0; n < 7; n++) await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByText("Generate my system").click();
    await page.waitForURL("**/home");
    const names = Object.keys(require("../src/lib/leveluplife/exercises/gymBody.json").fills);
    for (const [index, muscle] of names.entries()) {
      await page.goto(url + "/workout/routines");
      await page.getByText("Train by muscle", { exact: true }).click();
      const map = page.getByRole("img", { name: "Front and back muscle map" });
      const target = map.locator("g").nth(index).locator("path").first();
      // SVG path bounding boxes may contain points outside the painted shape.
      await map.scrollIntoViewIfNeeded();
      const point = await target.evaluate(path => {
        const box = path.getBBox();
        for (let y = .1; y < 1; y += .1) for (let x = .1; x < 1; x += .1) {
          const point = new DOMPoint(box.x + box.width*x, box.y + box.height*y).matrixTransform(path.getScreenCTM());
          const pixel = {x: Math.round(point.x), y: Math.round(point.y)};
          if (document.elementFromPoint(pixel.x, pixel.y) === path) return pixel;
        }
      });
      assert.ok(point, muscle);
      await page.mouse.click(point.x, point.y);
      const kit = page.getByLabel("Recommendation equipment");
      if (muscle === "biceps") assert.ok(await page.getByRole("heading",{name:"Biceps Focus"}).isVisible());
      await kit.selectOption("all");
      const card = page.locator("article").filter({has:page.getByRole("button",{name:"Preview"})}).first();
      await card.getByText("Preview").click();
      await card.getByText("Customize workout").waitFor();
      await card.getByText("Start workout").click();
      await page.waitForURL("**/workout/play");
      await page.reload();
      for (let i=0; i<100 && !page.url().endsWith("/summary"); i++) {
        const done=page.getByRole("button",{name:/^(finish hold|complete exercise|set \d+ done|skip rest)$/i}).first();
        await done.click();
        await page.waitForTimeout(100);
      }
      await page.waitForURL("**/workout/summary");
      await page.reload();
      const count = await page.evaluate(()=>JSON.parse(localStorage.getItem("leveluplife.v1")).workoutHistory.length);
      assert.equal(count,index+1);
      console.log(muscle, "completed and persisted");
    }
    await page.goto(url + "/workout/routines");
    await page.getByText("Train by muscle", {exact:true}).click();
    for (const name of ["biceps","back"]) await page.getByRole("button",{name,exact:true}).click();
    await page.getByLabel("Recommendation equipment").selectOption("all");
    const mix=page.locator("article").filter({has:page.getByRole("heading",{name:"Selected muscles",exact:true})});
    await mix.getByText("Preview").click();
    await mix.getByText("Customize workout").click();
    await page.getByLabel("Routine name").fill("QA mixed routine");
    await page.getByLabel("Sets × reps or time").first().fill("2 × 8");
    await page.getByRole("button",{name:"Save routine",exact:true}).click();
    await page.reload();
    await page.getByRole("heading",{name:"QA mixed routine"}).waitFor();
    await page.getByRole("button",{name:"Start routine",exact:true}).click();
    await page.waitForURL("**/workout/play");
    await page.goto(url+"/workout/routines");
    await page.getByText("Train by muscle",{exact:true}).click();
    await page.getByRole("button",{name:"biceps",exact:true}).click();
    await page.getByRole("link",{name:/Resume your current workout/}).click();
    await page.waitForURL("**/workout/play");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
