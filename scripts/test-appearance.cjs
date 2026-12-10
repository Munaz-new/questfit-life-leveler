// Run against a local production preview with playwright-core on NODE_PATH.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const base = process.env.PREVIEW_URL || "http://127.0.0.1:4587";
const output = process.env.SCREENSHOT_DIR;
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox"]});
  try {
    const page = await browser.newPage({colorScheme:"dark",viewport:{width:390,height:844},reducedMotion:"reduce"});
    await page.goto(base+"/auth");
    await page.getByRole("button",{name:"Continue as guest",exact:true}).click();
    for(let step=0;step<7;step++) await page.getByRole("button",{name:"Continue",exact:true}).click();
    await page.getByText("Generate my system").click();
    await page.waitForURL("**/home");
    await page.waitForFunction(()=>document.documentElement.dataset.appearance==="light");
    await page.goto(base+"/profile");
    await page.getByRole("button",{name:/Zen Mode/}).click();
    await page.locator('.quest-shell[data-mode="zen"]').waitFor();
    for(const appearance of ["light","apple-light","gruvbox","default"]){
      await page.goto(base+"/profile");
      await page.getByLabel("Color theme").selectOption(appearance);
      if(appearance==="default"){
        await page.emulateMedia({colorScheme:"light"});
        await page.waitForFunction(()=>document.documentElement.dataset.appearance==="light");
        await page.emulateMedia({colorScheme:"dark"});
        await page.waitForFunction(()=>document.documentElement.dataset.appearance==="dark");
      }
      for(const route of ["home","profile","exercises","body","workout/routines","progress","history","daily-coaching","nutrition","journal","quests","progress-mirror","workout/tools","workout"]){
        await page.goto(base+"/"+route);
        await page.locator(".quest-shell").waitFor();
        await page.waitForFunction(a=>document.documentElement.dataset.appearance===a,appearance==="default"?"dark":appearance);
        assert.equal(await page.locator("html").evaluate(el=>getComputedStyle(el).colorScheme),(appearance==="light" || appearance==="apple-light")?"light":"dark");
        if(route==="exercises"){
          const input=page.getByRole("textbox",{name:"Search exercises"});
          await input.fill("curl");
          if(appearance==="light") for(const el of [input,page.getByLabel("Catalog")]){
            const colors=await el.evaluate(node=>[getComputedStyle(node).backgroundColor,getComputedStyle(node).color]);
            assert.deepEqual(colors,["rgb(255, 255, 255)","rgb(29, 29, 31)"]);
          }
          await input.fill("");
        }
        if(output){
          fs.mkdirSync(output+"/"+appearance,{recursive:true});
          await page.waitForTimeout(500);
          if(route==="progress"){
            const skills=page.getByText("Skills",{exact:true}).last();
            if(await skills.count()){
              await skills.scrollIntoViewIfNeeded();
              await page.screenshot({path:output+"/"+appearance+"/skills.png",animations:"disabled"});
              await page.evaluate(()=>window.scrollTo(0,0));
            }
          }
          await page.screenshot({path:output+"/"+appearance+"/"+route.replaceAll("/","-")+".png",animations:"disabled"});
        }
      }
      console.log(appearance+" passed");
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
