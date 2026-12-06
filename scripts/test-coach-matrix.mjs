// Use the same TS/JSX resolver as the application.
import assert from "node:assert/strict";
import {createServer} from "vite";
import {readFileSync} from "node:fs";
const server = await createServer({configFile:false,server:{middlewareMode:true},resolve:{alias:{"@":new URL("../src",import.meta.url).pathname}}});
try {
  const { generatePlans,kitOptions,coachCatalog }=await server.ssrLoadModule("/src/lib/leveluplife/exercises/muscleCoach.ts");
  const muscles=Object.keys(JSON.parse(readFileSync(new URL("../src/lib/leveluplife/exercises/gymBody.json",import.meta.url))).fills);
  const byId=new Map(coachCatalog.map(e=>[e.id,e]));
  let total=0,empty=0;
  for(const muscle of muscles) for(const level of ["beginner","intermediate","advanced"]) for(const kit of ["profile","all",...kitOptions]) for(const minutes of [5,20,60]){
    const state={profile:{level,equipment:[]},workoutHistory:[]};
    const plans=generatePlans(muscle,kit,minutes,state);
    if(kit==="all") assert.ok(plans.length,muscle);
    for(const p of plans){
      assert.ok(p.minutes<=minutes);
      assert.ok(p.groups.includes(muscle));
      assert.ok(p.exercises.length);
      assert.equal(new Set(p.exercises.map(e=>e.id)).size,p.exercises.length);
      for(const e of p.exercises){
        const item=byId.get(e.id);
        assert.ok(item);
        assert.ok(kit==="all" || item.gymMane.equipment==="Bodyweight" || item.gymMane.equipment===kit);
      }
    }
    total++;
    if(!plans.length)empty++;
  }
  console.log(total,"scenarios passed;",empty,"returned no compatible plan");
} finally {await server.close();}
