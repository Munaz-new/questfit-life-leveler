const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox"]});
  try {
    const page=await browser.newPage({viewport:{width:360,height:800},reducedMotion:"reduce"});
    const url=process.env.PREVIEW_URL;
    await page.goto(url+"/auth");
    await page.getByText("Continue as guest").click();
    for(let i=0;i<7;i++) await page.getByRole("button",{name:"Continue",exact:true}).click();
    await page.getByText("Generate my system").click();
    await page.waitForURL("**/home");
    for(const entry of ["weight","measurements"]){
      await page.goto(url+"/body?entry="+entry);
      const form=page.locator("form").filter({hasText:"Save measurement"}).first();
      await form.locator("[name=value]").fill("72.5");
      await form.locator("[name=note]").fill("QA "+entry);
      await form.getByText("Save measurement").click();
      await page.reload();
      const row=page.locator(".log-row").filter({hasText:"QA "+entry});
      await row.waitFor();
      page.once("dialog",dialog=>dialog.dismiss());
      await row.getByText("Remove").click();
      assert.equal(await row.count(),1,"Cancel must preserve the measurement");
      page.once("dialog",dialog=>dialog.accept());
      await row.getByText("Remove").click();
      await row.waitFor({state:"detached"});
    }
    console.log("Weight and waist persisted; cancellation and confirmed removal passed");
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
