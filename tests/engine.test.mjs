import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createEngine,matchSlots,groupKey,sha256,seededRandom,shuffled} from "../src/engine.mjs";
import {createPersistence,RELEASE_NAMESPACE} from "../src/persistence.mjs";
const bytes=readFileSync(new URL("../data/"+(["beta","revised","revised-stage10","revised-stage14"].includes(process.env.EPITAPHIOS_TEST_DATA)?process.env.EPITAPHIOS_TEST_DATA+"/":"")+"questions.json",import.meta.url));
const rules=JSON.parse(readFileSync(new URL("../data/"+(["beta","revised","revised-stage10","revised-stage14"].includes(process.env.EPITAPHIOS_TEST_DATA)?process.env.EPITAPHIOS_TEST_DATA+"/":"")+"game-rules.json",import.meta.url),"utf8"));
const bank=JSON.parse(bytes.toString("utf8")),byId=new Map(bank.questions.map(q=>[q.id,q]));
const engine=await createEngine(bytes,rules);
const t=1000;
const parse=h=>JSON.parse(engine.serialize(h));
const offer=(settings={},seed=12,history={})=>engine.prepare(settings,history,seed);
function launch(settings={},seed=12,kind="strict",history={}){
  const o=offer(settings,seed,history),p=o.options.find(x=>x.kind===kind);
  assert(p,"expected offer "+kind);
  return engine.start(o,p.id,{pilotApproved:true,acceptAlternative:true,now:t});
}
const cur=h=>parse(h).slots[parse(h).cursor];
const correctIndex=h=>{const x=cur(h);return x.order.indexOf(byId.get(x.id).correct_index);};
const wrongIndex=h=>{const x=cur(h);return x.order.findIndex(i=>i!==byId.get(x.id).correct_index&&!x.removed.includes(i));};
const selectCorrect=(h,now=t+1)=>{assert(engine.select(h,correctIndex(h),now));assert(engine.commit(h,now));};
const selectWrong=(h,now=t+1)=>{assert(engine.select(h,wrongIndex(h),now));assert(engine.commit(h,now));};
function finish(h,{answer=false,now=t+1}={}){
  for(let i=0;i<100;i++){
    const v=engine.view(h,now);if(v.phase==="complete")return;
    if(v.phase==="awaiting_start")assert(engine.startQuestion(h,now));
    else if(v.phase==="presenting"){if(answer)selectCorrect(h,now);else assert(engine.pass(h,now));}
    else if(v.phase==="locked")assert(engine.reveal(h,now));
    else if(v.phase==="feedback")assert(engine.advance(h,now));
    now++;
  }
  assert.fail("non-terminating session");
}
function checkGroups(s){
  assert.equal(new Set(s.slots.map(x=>x.id)).size,s.slots.length);
  assert.equal(new Set(s.slots.map(x=>x.group)).size,s.slots.length);
  assert(s.slots.every(x=>x.group===groupKey(byId.get(x.id))));
}

test("bank integrity: exact file hash, 500 questions, 486 core",async()=>{
  assert.equal(await sha256(bytes),rules.bank.sha256);
  assert.equal(engine.metadata.count,500);assert.equal(engine.metadata.coreCount,486);assert.equal(engine.metadata.units.length,15);
});
test("modified byte, incompatible rule, and wrong SHA-256 are rejected",async()=>{
  const bad=Buffer.from(bytes);bad[42]^=1;await assert.rejects(createEngine(bad,rules),/SHA-256/);
  const wrong=structuredClone(rules);wrong.design_version="0.0.0";await assert.rejects(createEngine(bytes,wrong),/κανόνων/);
  const count=structuredClone(rules);count.bank.expected_count=499;await assert.rejects(createEngine(bytes,count));
});
test("matching succeeds on greedy trap, respects blocked groups and namespaces",()=>{
  const a={id:"a",difficulty:"easy",session_exclusion_group:"A"},a2={id:"a2",difficulty:"hard",session_exclusion_group:"A"},b={id:"b",difficulty:"easy",session_exclusion_group:"B"};
  const slots=[{difficulty:"easy"},{difficulty:"hard"}];
  const m=matchSlots([a,a2,b],slots,{seed:7});assert.equal(m[0].question.id,"b");assert.equal(m[1].question.id,"a2");
  assert.equal(matchSlots([a,a2,b],slots,{blocked:["group:B"]}),null);
  assert.notEqual(groupKey({id:"A"}),groupKey(a));
});
test("seeded shuffle, deterministic distinct-group plan, and soft preference",()=>{
  assert.deepEqual(shuffled([0,1,2,3],seededRandom(42)),shuffled([0,1,2,3],seededRandom(42)));
  const a={id:"a",difficulty:"easy",session_exclusion_group:"A"},b={id:"b",difficulty:"easy",session_exclusion_group:"B"};
  assert.equal(matchSlots([a,b],[{}],{practice:true,missed:["b"],recent:["b"],seed:4})[0].question.id,"b");
  assert.equal(matchSlots([a,b],[{}],{recent:["a"],seed:4})[0].question.id,"b");
  const s1=parse(launch({mode:"challenge"},123)),s2=parse(launch({mode:"challenge"},123)),s3=parse(launch({mode:"challenge"},124));
  assert.deepEqual(s1.slots,s2.slots);assert.notDeepEqual(s1.slots,s3.slots);
});
test("all sixteen default templates feasible across 12 reproducible seeds",()=>{
  for(let seed=1;seed<=12;seed++){
    for(const n of rules.mode.practice.length_options){const s=parse(launch({mode:"practice",length:n},seed));assert.equal(s.slots.length,n);checkGroups(s);assert(s.slots.every(x=>byId.get(x.id).teaching_mode!=="CONTEXT"));}
    for(const n of rules.mode.challenge.length_options){const h=launch({mode:"challenge",length:n},seed),s=parse(h);checkGroups(s);assert.deepEqual(s.slots.map(x=>x.slot),rules.mode.challenge.default_scope_slot_templates[n]);assert.equal(s.slots.length,n);assert.equal(engine.summarize(h).max,{6:850,9:1300,12:1750}[n]);}
    for(const n of rules.mode.classroom.questions_per_team_options)for(const k of rules.mode.classroom.team_count_options){
      const h=launch({mode:"classroom",length:n,teams:k},seed),s=parse(h);checkGroups(s);assert.equal(s.slots.length,n*k);
      const template=rules.mode.classroom.default_scope_round_templates[n].flatMap((x,round)=>Array.from({length:k},(_,team)=>({...x,round,team})));
      assert.deepEqual(s.slots.map(x=>x.slot),template);
      for(let i=0;i<k;i++)assert.equal(engine.summarize(h,i).max,{4:600,6:900,8:1150}[n]);
    }
  }
});
test("filters OR within field, AND across fields; no silent expansion",()=>{
  const s=parse(launch({mode:"practice",length:10,filters:{unit_id:["K37","K40"],primary_category:["LEXIS","GRAMMAR"],difficulty:["medium"]}},25));
  for(const x of s.slots){const q=byId.get(x.id);assert(["K37","K40"].includes(q.unit_id));assert(["LEXIS","GRAMMAR"].includes(q.primary_category));assert.equal(q.difficulty,"medium");}
  assert.equal(offer({mode:"practice",filters:{unit_id:["K34"]}}).poolCount,0);
  const ctx=launch({mode:"practice",length:5,includeContext:true,filters:{unit_id:["K34"]}});assert(parse(ctx).slots.every(x=>byId.get(x.id).unit_id==="K34"));
  const g=launch({mode:"practice",length:5,filters:{unit_id:["G"]}});assert(parse(g).slots.every(x=>byId.get(x.id).unit_id==="G"));
  assert.throws(()=>offer({filters:{bogus:[]}}),/Άγνωστο φίλτρο/);
  assert.throws(()=>offer({filters:{unit_id:["K99"]}}));assert.throws(()=>offer({mode:"practice",timerSeconds:30}));assert.throws(()=>offer({mode:"classroom",teams:5}));assert.throws(()=>offer({mode:"challenge",length:7}));assert.throws(()=>offer({includeContext:"true"}));
});
test("narrow filters shorten practice, explicit acceptance and no hidden plan",()=>{
  const o=offer({mode:"practice",length:20,filters:{unit_id:["G"],difficulty:["easy"]}});
  assert.equal(o.capacity,1);assert.equal(o.options[0].kind,"shorter");assert.equal(o.options[0].length,1);
  assert(!("plan" in o)&&!("questions" in o.options[0]));
  assert.throws(()=>engine.start(o,o.options[0].id,{pilotApproved:true,now:t}),/ρητή αποδοχή/);
  const h=engine.start(o,o.options[0].id,{pilotApproved:true,acceptAlternative:true,now:t});assert.equal(parse(h).slots.length,1);
});
test("alternative mixed distribution keeps filters and recalculates max",()=>{
  const settings={mode:"challenge",length:12,filters:{unit_id:["K40"],difficulty:["medium"]}};
  const o=offer(settings);assert(!o.options.some(x=>x.kind==="strict"));
  const m=o.options.find(x=>x.kind==="mixed");assert(m);assert.equal(m.length,12);assert.deepEqual(m.difficultyCounts,{easy:0,medium:12,hard:0});assert.equal(m.maxPoints,1800);
  assert.throws(()=>engine.start(o,m.id,{pilotApproved:true,now:t}),/ρητή αποδοχή/);
  const h=engine.start(o,m.id,{pilotApproved:true,acceptAlternative:true,now:t});assert(parse(h).slots.every(x=>byId.get(x.id).unit_id==="K40"&&byId.get(x.id).difficulty==="medium"));assert.equal(engine.summarize(h).max,1800);
  const restored=engine.restore(engine.serialize(h),t+1);assert.equal(engine.summarize(restored).max,1800);
});
test("GENERAL strict and small K34 classroom do not pretend feasibility",()=>{
  const g=offer({mode:"challenge",length:12,filters:{unit_id:["G"]}});assert(!g.options.some(x=>x.kind==="strict"));
  const impossible=offer({mode:"classroom",length:8,teams:4,includeContext:true,filters:{unit_id:["K34"]}});assert.equal(impossible.options.length,0);assert(impossible.warning);assert.equal(impossible.settings.teams,4);
  const ctxOff=offer({mode:"classroom",length:4,teams:2,filters:{unit_id:["K34"]}});assert.equal(ctxOff.capacity,0);
});
test("mixed classroom keeps equal difficulty rounds, teams and max scores",()=>{
  const o=offer({mode:"classroom",length:4,teams:4,filters:{unit_id:["K40"],difficulty:["medium"]}});
  const m=o.options.find(x=>x.kind==="mixed");assert(m);const h=engine.start(o,m.id,{pilotApproved:true,acceptAlternative:true,now:t});const s=parse(h);
  assert.equal(s.slots.length,16);assert.equal(s.settings.teams,4);checkGroups(s);
  for(let round=0;round<4;round++){const xs=s.slots.filter(x=>x.slot.round===round);assert.deepEqual(xs.map(x=>x.slot.team),[0,1,2,3]);assert(xs.every(x=>x.slot.difficulty==="medium"));}
  assert(engine.standings(h).every(x=>x.max===600));
});
test("pilot gate and forged offers fail closed",()=>{
  const o=offer({mode:"challenge",length:6});
  assert.throws(()=>engine.start(o,"strict-6",{now:t}),/πιλοτικής/);
  assert.throws(()=>engine.start(structuredClone(o),"strict-6",{pilotApproved:true,now:t}),/Άγνωστη/);
  assert.throws(()=>engine.start(o,"mixed-6",{pilotApproved:true,acceptAlternative:true,now:t}),/εφικτή/);
});
test("displayed option mapping, no answer in presentation, only one committed result",()=>{
  const h=launch({mode:"challenge",length:6},8);
  const v=engine.view(h,t);
  assert(!("feedback" in v));assert(!("correctDisplayedIndex" in v.question));assert(!("correct_index" in v.question));assert(!("source" in v.question));assert.equal(v.question.options.length,4);
  const q=byId.get(v.question.id);assert.equal(v.question.options[correctIndex(h)].text,q.options[q.correct_index]);assert.equal(v.question.stimulus,q.stimulus??null);
  assert.equal(engine.commit(h,t),false);selectCorrect(h,t+1);
  const f=engine.view(h,t+1).feedback;assert.equal(f.outcome,"correct");assert.equal(f.correctAnswer,q.options[q.correct_index]);assert.equal(f.citation,q.source.citation);assert.equal(f.explanation,q.explanation);assert.equal(engine.summarize(h).points,100);
  assert.equal(engine.commit(h,t+2),false);assert.equal(engine.select(h,0,t+2),false);assert.equal(engine.pass(h,t+2),false);assert.equal(engine.summarize(h).done,1);
  assert(engine.advance(h,t+3));assert.equal(engine.advance(h,t+3),false);
});
test("wrong, pass, correct: zero penalty, percentage and independent accuracy",()=>{
  const h=launch({mode:"challenge",length:6},3);
  selectWrong(h);assert(engine.advance(h,t+2));assert(engine.pass(h,t+3));assert(engine.advance(h,t+4));selectCorrect(h,t+5);
  const s=engine.summarize(h);assert.equal(s.done,3);assert.equal(s.correct,1);assert.equal(s.wrong,1);assert.equal(s.pass,1);assert.equal(s.points,150);assert.equal(s.accuracy,33.3);assert.equal(s.unassistedAccuracy,33.3);
  assert.equal(s.scorePercent,17.6);
});
test("two options removes exactly two incorrect choices and resets removed selection",()=>{
  const h=launch({mode:"challenge",length:6},15),x=cur(h),q=byId.get(x.id);
  const removed=shuffled([0,1,2,3].filter(i=>i!==q.correct_index),seededRandom((15+573)>>>0)).slice(0,2);
  assert(engine.select(h,x.order.indexOf(removed[0]),t));
  assert(engine.twoOptions(h,t+1));const v=engine.view(h,t+1);
  assert.equal(v.selectedDisplayedIndex,null);assert.equal(v.question.options.filter(o=>o.removed&&o.text===null).length,2);
  assert.equal(v.question.options[correctIndex(h)].removed,false);
  assert.equal(engine.select(h,x.order.indexOf(removed[0]),t+2),false);
  assert.equal(engine.twoOptions(h,t+2),false);assert.equal(engine.swap(h,t+2),false);
  selectCorrect(h,t+3);const s=engine.summarize(h);assert.equal(s.points,60);assert.equal(s.accuracy,100);assert.equal(s.unassistedAccuracy,null);
  assert.equal(engine.review(h)[0].assisted,true);
});
test("swap uses valid same-slot candidate; old/future groups reserved; restarts timer",()=>{
  const h=launch({mode:"challenge",length:12,timerSeconds:30},12),before=parse(h),old=before.slots[0];
  assert(engine.select(h,1,t+3000));assert(engine.swap(h,t+4000));const after=parse(h),x=after.slots[0];
  assert(!before.slots.some(v=>v.group===x.group));assert.notEqual(x.id,old.id);assert.deepEqual(x.slot,old.slot);
  assert.equal(byId.get(x.id).difficulty,byId.get(old.id).difficulty);assert.equal(byId.get(x.id).teaching_mode,byId.get(old.id).teaching_mode);
  assert.deepEqual(after.retired,[{id:old.id,group:old.group,index:0}]);assert.equal(after.deadline,t+34000);assert.equal(after.selected,null);assert.equal(engine.summarize(h).done,0);
  assert.equal(engine.twoOptions(h,t+4001),false);assert.equal(engine.swap(h,t+4001),false);
  assert.equal(engine.restore(engine.serialize(h),t+4001).id,h.id);
});
test("no swap candidate: no aid consumption or time reset",()=>{
  const h=launch({mode:"challenge",length:6,timerSeconds:30,filters:{unit_id:["K41"],primary_category:["LEXIS"]}},1);
  assert.equal(offer({mode:"challenge",length:6,filters:{unit_id:["K41"],primary_category:["LEXIS"]}},1).capacity,6);
  const before=parse(h);assert.equal(engine.view(h,t).aids.canSwap,false);assert.equal(engine.swap(h,t+1),false);const after=parse(h);
  assert.deepEqual(after.slots,before.slots);assert.deepEqual(after.aids,before.aids);assert.equal(after.deadline,before.deadline);
});
test("timer boundary, no speed bonus and backwards clock cannot extend deadline",()=>{
  const h=launch({mode:"challenge",length:6,timerSeconds:30});
  assert.equal(engine.view(h,t).remainingSeconds,30);assert.equal(engine.view(h,t+29999).remainingSeconds,1);assert.equal(engine.view(h,t+1).remainingSeconds,1);
  assert.equal(engine.select(h,correctIndex(h),t+30000),false);
  assert.equal(engine.view(h,t+30000).feedback.outcome,"timeout");assert.equal(engine.tick(h,t+31000),false);assert.equal(engine.summarize(h).points,0);assert.equal(engine.summarize(h).timeout,1);
  assert(engine.advance(h,t+31000));selectCorrect(h,t+31001);assert.equal(engine.summarize(h).points,100);
});
test("timed invalid controls trigger expiry rather than corrupting snapshot",()=>{
  const h=launch({mode:"challenge",length:6,timerSeconds:30});assert.equal(engine.advance(h,t+30001),false);
  const v=engine.view(engine.restore(engine.serialize(h),t+30001),t+30001);assert.equal(v.feedback.outcome,"timeout");
});
test("classroom manual timed start, teacher reveal, timeout hidden until reveal",()=>{
  const h=launch({mode:"classroom",length:4,teams:2,timerSeconds:30});
  assert.equal(engine.view(h,t).phase,"awaiting_start");assert(!("question" in engine.view(h,t)));assert.equal(engine.select(h,0,t+1000),false);
  assert(engine.startQuestion(h,t+2000));assert.equal(engine.view(h,t+2000).remainingSeconds,30);assert.equal(engine.swap(h,t+2001),false);
  selectCorrect(h,t+2002);const locked=engine.view(h,t+2002);assert.equal(locked.phase,"locked");assert(!("feedback" in locked));assert.equal(locked.summary.done,0);assert.equal(engine.review(h).length,0);assert.equal(engine.advance(h,t+2003),false);
  const restored=engine.restore(engine.serialize(h),t+2004);assert.equal(engine.view(restored,t+2004).phase,"locked");
  assert(engine.reveal(h,t+2005));assert.equal(engine.view(h,t+2005).feedback.outcome,"correct");assert(engine.advance(h,t+2006));
  assert.equal(engine.view(h,t+2006).team,1);assert.equal(engine.view(h,t+2006).phase,"awaiting_start");assert(engine.startQuestion(h,t+3000));
  assert(engine.tick(h,t+33000));assert.equal(engine.view(h,t+33000).phase,"locked");assert.equal(engine.summarize(h,1).timeout,0);assert(engine.reveal(h,t+33001));assert.equal(engine.summarize(h,1).timeout,1);
});
test("classroom independent aids, equal rounds, ties share place, no speed tie",()=>{
  const h=launch({mode:"classroom",length:4,teams:3});
  for(let i=0;i<12;i++){
    const v=engine.view(h,t+i);assert.equal(v.team,i%3);assert.equal(v.round,Math.floor(i/3)+1);
    if(i<3)assert(engine.twoOptions(h,t+i));
    else assert.equal(engine.twoOptions(h,t+i),false);
    selectCorrect(h,t+i);assert(engine.reveal(h,t+i));assert(engine.advance(h,t+i));
  }
  assert.equal(engine.view(h,t+13).phase,"complete");
  const rows=engine.standings(h);assert(rows.every(x=>x.rank===1&&x.points===560&&x.max===600&&x.correct===4&&x.unassistedDone===3));
});
test("complete all-correct challenge max, final phase and exactly one review per slot",()=>{
  const h=launch({mode:"challenge",length:12});finish(h,{answer:true});const v=engine.view(h,t+100);
  assert.equal(v.phase,"complete");assert.equal(v.summary.points,1750);assert.equal(v.summary.scorePercent,100);assert.equal(engine.review(h).length,12);assert.equal(engine.advance(h,t+101),false);
  assert.equal(engine.view(engine.restore(engine.serialize(h),t+102),t+102).phase,"complete");
});
test("practice is unscored and untimed, no aid; progress idempotent and separated",()=>{
  const h=launch({mode:"practice",length:5});assert.equal(engine.view(h,t).remainingSeconds,null);assert.equal(engine.twoOptions(h,t),false);assert.equal(engine.swap(h,t),false);
  assert.throws(()=>engine.recordProgress(h),/ολοκλήρωση/);finish(h);
  const stats=engine.summarize(h);assert.equal(stats.points,0);assert.equal(stats.max,0);assert.equal(stats.scorePercent,null);assert.equal(stats.pass,5);
  const p=engine.recordProgress(h),p2=engine.recordProgress(h,p);assert.deepEqual(p,p2);assert.equal(Object.keys(p.modes.practice.byQuestion).length,5);assert.equal(Object.keys(p.modes.challenge.byQuestion).length,0);
  const history=engine.historyFrom(p,"practice");assert.equal(history.missed.length,5);assert.equal(history.recent.length,1);
  const h2=launch({mode:"practice",length:5},14,"strict",history);finish(h2,{answer:true});const p3=engine.recordProgress(h2,p);assert.equal(p3.modes.practice.recent.length,2);
});
test("CSV anonymized, only complete, includes visible outcome once",()=>{
  const h=launch({mode:"practice",length:5});assert.throws(()=>engine.exportCSV(h));
  finish(h);const csv=engine.exportCSV(h);assert.equal(csv.trim().split("\r\n").length,6);assert(csv.startsWith('"mode","team","question_id"'));assert(!csv.includes("prompt"));assert(!csv.includes("email"));assert.equal(csv.match(/"pass"/g).length,5);
});
test("restore preserves assistance, selection and time; expiry at resume",()=>{
  const h=launch({mode:"challenge",length:6,timerSeconds:30});assert(engine.twoOptions(h,t+500));assert(engine.select(h,correctIndex(h),t+1000));
  const resumed=engine.restore(engine.serialize(h),t+2000);const v=engine.view(resumed,t+2000);assert.equal(v.selectedDisplayedIndex,correctIndex(resumed));assert.equal(v.remainingSeconds,28);
  assert(engine.commit(resumed,t+3000));assert.equal(engine.summarize(resumed).points,60);
  const expired=engine.restore(engine.serialize(h),t+30000);assert.equal(engine.view(expired,t+30000).feedback.outcome,"timeout");assert.equal(engine.summarize(expired).points,0);
});
test("restore rejects wrong hash, duplicate group, bad permutation, wrong score and invalid round",()=>{
  const h=launch({mode:"challenge",length:6});const s=parse(h);
  const badHash=structuredClone(s);badHash.bankHash="x";assert.throws(()=>engine.restore(JSON.stringify(badHash),t));
  const dup=structuredClone(s);dup.slots[1]=structuredClone(dup.slots[0]);assert.throws(()=>engine.restore(JSON.stringify(dup),t));
  const sorted=structuredClone(s);sorted.slots[0].order=[0,0,2,3];assert.throws(()=>engine.restore(JSON.stringify(sorted),t));
  const reorder=structuredClone(s);reorder.slots[0].order.reverse();assert.throws(()=>engine.restore(JSON.stringify(reorder),t));
  selectCorrect(h);const badScore=parse(h);badScore.slots[0].result.points=999;assert.throws(()=>engine.restore(JSON.stringify(badScore),t+1));
  const team=launch({mode:"classroom",length:4,teams:2}),b=parse(team);b.slots[1].slot.team=0;assert.throws(()=>engine.restore(JSON.stringify(b),t));
});
function fakeDisk(){
  const map=new Map(),calls={gets:0,sets:0,removes:0};
  return {map,calls,getItem(k){calls.gets++;return map.get(k)??null;},setItem(k,v){calls.sets++;map.set(k,v);},removeItem(k){calls.removes++;map.delete(k);}};
}
test("persistence is opt-in; disabled reads/writes only memory",()=>{
  const storage=fakeDisk(),p=createPersistence(engine,{storage});const h=launch({mode:"practice",length:5});
  assert.equal(p.saveActive(h).persisted,false);assert.equal(p.loadActive("practice",t).id,h.id);
  finish(h);p.finish(h);assert.equal(p.loadProgress().modes.practice.applied.length,1);
  assert.deepEqual(storage.calls,{gets:0,sets:0,removes:0});
});
test("persistence restores by mode and classroom is not stored unless separately enabled",()=>{
  const storage=fakeDisk(),p=createPersistence(engine,{optIn:true,storage});
  const h=launch({mode:"practice",length:5});assert(p.saveActive(h).persisted);const classH=launch({mode:"classroom",length:4});assert.equal(p.saveActive(classH).persisted,false);
  const fresh=createPersistence(engine,{optIn:true,storage});assert.equal(fresh.loadActive("practice",t).id,h.id);assert.equal(fresh.loadActive("classroom",t),null);
  finish(classH);p.finish(classH);assert.equal(p.loadProgress().modes.classroom.applied.length,1);assert.equal(fresh.loadProgress().modes.classroom.applied.length,0);
  const classroom=createPersistence(engine,{optIn:true,classroomOptIn:true,storage});const c=launch({mode:"classroom",length:4});assert(classroom.saveActive(c).persisted);
  assert.equal(createPersistence(engine,{optIn:true,classroomOptIn:true,storage}).loadActive("classroom",t).id,c.id);
});
test("storage errors gracefully fall back; reset only own project keys",()=>{
  const storage=fakeDisk();storage.map.set("other-app","keep");const p=createPersistence(engine,{optIn:true,storage});const h=launch({mode:"practice",length:5});p.saveActive(h);p.clear();
  assert.equal(storage.map.get("other-app"),"keep");assert.equal(p.loadActive("practice",t),null);
  const bad=fakeDisk();bad.setItem=()=>{throw new Error("quota");};const q=createPersistence(engine,{optIn:true,storage:bad});assert.equal(q.saveActive(h).persisted,false);assert.equal(q.loadActive("practice",t).id,h.id);assert(q.status().notices.length);
});
test("stale bank snapshot and malformed progress are discarded with notice",()=>{
  const storage=fakeDisk(),p=createPersistence(engine,{storage,optIn:true});
  const h=launch({mode:"practice",length:5});const raw=parse(h);raw.bankHash="old";storage.map.set("epitaphios2:v1:active:practice",JSON.stringify(raw));
  storage.map.set("epitaphios2:v1:progress:challenge",JSON.stringify({version:1,bankHash:"old",data:{}}));
  assert.equal(p.loadActive("practice",t),null);assert.equal(p.loadProgress().modes.challenge.applied.length,0);assert.equal(p.status().notices.length,2);
});
test("48 full simulated games: round-trip every state, varied actions and independent score oracle",()=>{
  const configs=[
    ...rules.mode.practice.length_options.map(length=>({mode:"practice",length})),
    ...rules.mode.challenge.length_options.map(length=>({mode:"challenge",length})),
    ...rules.mode.classroom.questions_per_team_options.flatMap(length=>rules.mode.classroom.team_count_options.map(teams=>({mode:"classroom",length,teams})))
  ];
  for(let seed=1;seed<=3;seed++)for(const cfg of configs){
    const rand=seededRandom(seed*1234+cfg.length),settings={...cfg,timerSeconds:cfg.mode!=="practice"&&seed!==2?30:0};
    let h=launch(settings,seed),now=t,steps=0;
    while(true){
      h=engine.restore(engine.serialize(h),now);const v=engine.view(h,now);
      if(v.phase==="complete")break;
      assert(++steps<=200,"state machine failed to terminate");
      if(v.phase==="awaiting_start")assert(engine.startQuestion(h,now));
      else if(v.phase==="presenting"){
        const x=rand();
        if(x<0.13&&v.aids.canSwap)assert(engine.swap(h,now));
        else if(x<0.28&&v.aids.canTwoOptions)assert(engine.twoOptions(h,now));
        else if(x<0.42&&settings.timerSeconds){now+=30000;assert(engine.tick(h,now));}
        else if(x<0.56)assert(engine.pass(h,now));
        else if(x<0.75)selectWrong(h,now);
        else selectCorrect(h,now);
      }else if(v.phase==="locked"){assert(!("feedback" in v));assert(engine.reveal(h,now));}
      else {assert.equal(v.phase,"feedback");assert(engine.advance(h,now));}
      now++;
    }
    const s=parse(h),view=engine.view(h,now);checkGroups(s);
    const expected=s.slots.reduce((sum,x)=>sum+(cfg.mode!=="practice"&&x.result.outcome==="correct"?rules.scoring.base_points[byId.get(x.id).difficulty]*(x.assisted?0.6:1):0),0);
    assert.equal(view.summary.points,expected);assert.equal(view.summary.done,s.slots.length);assert.equal(engine.review(h).length,s.slots.length);
    assert.equal(engine.exportCSV(h).trim().split("\r\n").length,s.slots.length+1);
    if(cfg.mode==="classroom"){const rows=engine.standings(h);assert(rows.every(x=>x.done===cfg.length));assert.equal(rows.reduce((sum,r)=>sum+r.points,0),expected);assert(rows.every(x=>x.rank===1+rows.filter(y=>y.points>x.points).length));}
  }
});
test("Stage 5 regression — four team labels agree in live view, standings and CSV",()=>{
  const h=launch({mode:"classroom",length:4,teams:4});
  const labels=["Α","Β","Γ","Δ"];
  for(let i=0;i<16;i++){
    const v=engine.view(h,t+i);
    assert.deepEqual(v.standings.map(x=>x.label),labels);
    assert.equal(v.teamLabel,labels[i%4]);
    assert(engine.pass(h,t+i));assert(engine.reveal(h,t+i));assert(engine.advance(h,t+i));
  }
  assert.deepEqual(engine.exportCSV(h).trim().split("\r\n").slice(1).map(row=>row.split(",")[1].replaceAll('"',"")),Array.from({length:16},(_,i)=>labels[i%4]));
});

test("Stage 12 regression: UI release namespace is supported and isolated",()=>{
  const storage=fakeDisk(),h=launch({mode:"practice",length:5});
  const old=["epitaphios2:v1:active:practice","epitaphios2:beta:v1:active:practice","epitaphios2:release:v1:active:practice","epitaphios2:release-1.0.1-rc.3:v1:active:practice","epitaphios2:release-1.0.1-rc.4:v1:active:practice","other-app"];
  for(const key of old)storage.map.set(key,"keep");
  const memory=createPersistence(engine,{namespace:RELEASE_NAMESPACE,storage});
  assert.equal(memory.saveActive(h).persisted,false);
  assert.equal(memory.loadActive("practice",t).id,h.id);
  assert.deepEqual(storage.calls,{gets:0,sets:0,removes:0});
  const disk=createPersistence(engine,{namespace:RELEASE_NAMESPACE,optIn:true,storage});
  assert.equal(disk.saveActive(h).persisted,true);
  assert.equal(createPersistence(engine,{namespace:RELEASE_NAMESPACE,optIn:true,storage}).loadActive("practice",t).id,h.id);
  assert.equal(storage.map.has("epitaphios2:"+RELEASE_NAMESPACE+":v1:active:practice"),true);
  disk.clear();
  assert.equal(storage.map.has("epitaphios2:"+RELEASE_NAMESPACE+":v1:active:practice"),false);
  for(const key of old)assert.equal(storage.map.get(key),"keep");
  assert.throws(()=>createPersistence(engine,{namespace:"unknown-release",storage}));
});
