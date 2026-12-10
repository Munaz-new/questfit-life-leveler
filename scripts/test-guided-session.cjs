const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox"]});
  try {
    const page=await browser.newPage({viewport:{width:360,height:800},reducedMotion:"reduce"});
    const url=process.env.PREVIEW_URL;
    await page.goto(url+"/auth");
    await page.getByRole("button",{name:"Continue as guest",exact:true}).click();
    for(let i=0;i<7;i++) await page.getByRole("button",{name:"Continue",exact:true}).click();
    await page.getByText("Generate my system").click();
    await page.waitForURL("**/home");
    await page.goto(url+"/workout");
    const generate=page.getByRole("button",{name:/generate my protocol/i});
    await generate.click();
    await page.getByRole("button",{name:/start quest/i}).click();
    await page.waitForURL("**/workout/play");
    await page.getByRole("button",{name:"Pause workout and return home"}).click();
    await page.waitForURL("**/home");
    await page.goto(url+"/workout");
    page.once("dialog",dialog=>dialog.dismiss());
    await page.getByRole("button",{name:"Start fresh"}).click();
    assert.ok(await page.getByRole("heading",{name:"Mission in progress"}).isVisible(),"Cancel must preserve the active session");
    await page.goto(url+"/home");
    await page.reload();
    await page.getByText("Resume workout",{exact:true}).click();
    await page.waitForURL("**/workout/play");
    let sawRest=false;
    for(let i=0;i<120 && !page.url().endsWith("/summary");i++){
      const action=page.getByRole("button",{name:/^(finish hold|complete exercise|set \d+ done|skip rest)$/i}).first();
      await action.waitFor();
      if(/skip rest/i.test(await action.innerText())) sawRest=true;
      await action.click();
      await page.waitForTimeout(100);
    }
    await page.waitForURL("**/workout/summary");
    await page.reload();
    const state=await page.evaluate(()=>JSON.parse(localStorage.getItem("leveluplife.v1")));
    assert.equal(state.workoutHistory.length,1);
    assert.equal(state.activeSession,null);
    assert.ok(state.xp>0);
    console.log("Guided workout, pause, home resume, completion and persisted XP passed. Rest observed:",sawRest);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
