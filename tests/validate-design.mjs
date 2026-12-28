// Stage 3 design feasibility: this is not the Stage 4 gameplay selection engine.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const rules = JSON.parse(readFileSync(new URL("../data/"+(["beta","revised","revised-stage10","revised-stage14"].includes(process.env.EPITAPHIOS_TEST_DATA)?process.env.EPITAPHIOS_TEST_DATA+"/":"")+"game-rules.json", import.meta.url), "utf8"));
const bytes = readFileSync(new URL("../data/"+(["beta","revised","revised-stage10","revised-stage14"].includes(process.env.EPITAPHIOS_TEST_DATA)?process.env.EPITAPHIOS_TEST_DATA+"/":"")+"questions.json", import.meta.url));
const bank = JSON.parse(bytes.toString("utf8"));
const qs = bank.questions;
assert.equal(createHash("sha256").update(bytes).digest("hex"), rules.bank.sha256, "bank SHA-256");
assert.equal(bank.schema_version,rules.bank.schema_version);
assert.equal(bank.status,rules.bank.status);
assert.equal(qs.length,rules.bank.expected_count);
assert.equal(bank.correct_index_base,rules.bank.correct_index_base);
assert.equal(new Set(qs.map(q=>q.id)).size,qs.length);
const core = qs.filter(q=>rules.bank.default_eligible_modes.includes(q.teaching_mode));
assert.equal(core.length,rules.bank.default_eligible_count);
assert(!core.some(q=>q.unit_id==="K34"));
const key = q => q.session_exclusion_group ? "group:"+q.session_exclusion_group : "id:"+q.id;
const filter = (opts={}) => qs.filter(q =>
  (rules.bank.default_eligible_modes.includes(q.teaching_mode) || (opts.includeContext===true && q.teaching_mode===rules.bank.optional_context_mode))
  && (!opts.unitIds?.length || opts.unitIds.includes(q.unit_id))
  && (!opts.categories?.length || opts.categories.includes(q.primary_category))
  && (!opts.teachingModes?.length || opts.teachingModes.includes(q.teaching_mode))
  && (!opts.difficulties?.length || opts.difficulties.includes(q.difficulty)));
const base = rules.scoring.base_points;
const sumMax = slots => slots.reduce((n,s)=>n+base[s.difficulty],0);

// Maximum matching on slot -> exclusion group. A concrete item is only
// needed to witness that a group fits that slot; the runtime engine will
// add seeded ranking, recency, swaps, state, scoring and UX.
function witness(slots,pool){
  const adj=slots.map(s=>{
    const candidates=new Map();
    for(const q of pool) if((!s.difficulty||q.difficulty===s.difficulty)&&(!s.teaching_mode||q.teaching_mode===s.teaching_mode)){
      if(!candidates.has(key(q))) candidates.set(key(q),q);
    }
    return candidates;
  });
  const owner=new Map();
  function augment(slot,seen){
    for(const group of adj[slot].keys()){
      if(seen.has(group)) continue;
      seen.add(group);
      if(!owner.has(group)||augment(owner.get(group),seen)){
        owner.set(group,slot); return true;
      }
    }
    return false;
  }
  for(const slot of slots.keys()) augment(slot,new Set());
  const assigned=new Map();
  for(const [g,i] of owner) assigned.set(i,adj[i].get(g));
  assert.equal(new Set([...assigned.values()].map(key)).size,assigned.size);
  assert.equal(new Set([...assigned.values()].map(q=>q.id)).size,assigned.size);
  for(const [i,q] of assigned){
    const s=slots[i];
    assert(!s.difficulty||s.difficulty===q.difficulty);
    assert(!s.teaching_mode||s.teaching_mode===q.teaching_mode);
    assert(pool.includes(q));
  }
  return assigned.size;
}
const results=[];
function test(name,slots,pool,expectFeasible=true){
  const n=witness(slots,pool);
  assert.equal(n===slots.length,expectFeasible,name);
  results.push({name,slots:slots.length,matched:n,feasible:n===slots.length,expected:expectFeasible});
}
const pt=rules.mode.practice;
for(const n of pt.length_options) test("practice default "+n,Array.from({length:n},()=>({})),core);
const ch=rules.mode.challenge;
for(const n of ch.length_options){
  const t=ch.default_scope_slot_templates[String(n)];
  assert.equal(t.length,n); assert.deepEqual(t.map(s=>s.difficulty),ch.difficulty_templates[String(n)]);
  test("challenge default "+n,t,core);
  console.log("challenge "+n+" max points "+sumMax(t));
}
const cl=rules.mode.classroom;
for(const n of cl.questions_per_team_options){
  const t=cl.default_scope_round_templates[String(n)];
  assert.equal(t.length,n); assert.deepEqual(t.map(s=>s.difficulty),cl.difficulty_templates[String(n)]);
  for(const k of cl.team_count_options) test("classroom default "+k+"×"+n,t.flatMap(s=>Array.from({length:k},()=>({...s}))),core);
  console.log("classroom "+n+" max points per team "+sumMax(t));
}
const filtered=(n)=>ch.difficulty_templates[String(n)].map(difficulty=>({difficulty}));
const filteredTeams=(n,k)=>cl.difficulty_templates[String(n)].flatMap(difficulty=>Array.from({length:k},()=>({difficulty})));
test("K37 challenge 12",filtered(12),filter({unitIds:["K37"]}));
test("K40 challenge 12",filtered(12),filter({unitIds:["K40"]}));
test("K34 practice 5 explicit context",Array.from({length:5},()=>({})),filter({unitIds:["K34"],includeContext:true}));
test("K34 blocked unless explicitly included",Array.from({length:5},()=>({})),filter({unitIds:["K34"]}),false);
test("GENERAL challenge 12 strict impossible",filtered(12),filter({unitIds:["G"]}),false);
test("K34 classroom 4×8 strict impossible",filteredTeams(8,4),filter({unitIds:["K34"],includeContext:true}),false);
assert.equal(rules.mode.challenge.default_timer_seconds,0);
assert.equal(rules.mode.classroom.default_timer_seconds,0);
assert.equal(rules.scoring.speed_bonus,0);
assert.equal(rules.scoring.two_options_multiplier,0.6);
console.table(results);
console.log("PASS: "+results.length+" design scenarios ("+results.filter(r=>r.feasible).length+" feasible, "+results.filter(r=>!r.feasible).length+" intentionally infeasible), bank integrity, templates and default scope.");
