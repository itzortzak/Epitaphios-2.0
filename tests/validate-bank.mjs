import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const bank = JSON.parse(readFileSync(new URL("../data/"+(["beta","revised","revised-stage10","revised-stage14"].includes(process.env.EPITAPHIOS_TEST_DATA)?process.env.EPITAPHIOS_TEST_DATA+"/":"")+"questions.json", import.meta.url), "utf8"));
const { questions, question_count, sources, unit_map } = bank;
const norm = s => s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
assert.equal(bank.correct_index_base, 0);
assert.equal(question_count, questions.length);
assert.equal(questions.length, 500);
assert.equal(new Set(questions.map(q => q.id)).size, questions.length);
assert.equal(new Set(questions.map(q => norm(q.prompt))).size, questions.length);
const counts=[0,0,0,0], units={}, categories={}, difficulty={}, batches={}, modes={}, groups=new Set();
const validCategories=["INTRO","CONTENT","INTERPRETATION","LEXIS","GRAMMAR","SYNTAX","RHETORIC","CRITICAL","SYNTHESIS"];
for (const q of questions) {
  assert.match(q.id,/^EPT-(?:I|K(?:3[4-9]|4[0-6])|G)-\d{3}$/);
  assert(q.id.startsWith("EPT-"+q.unit_id+"-"), q.id);
  assert(q.prompt.trim() && q.explanation.trim() && q.unit_name.trim(), q.id);
  assert.equal(q.options.length,4,q.id);
  assert(q.options.every(o=>typeof o==="string" && o.trim()), q.id);
  assert.equal(new Set(q.options.map(norm)).size,4,q.id);
  assert(Number.isInteger(q.correct_index) && q.correct_index>=0 && q.correct_index<4,q.id);
  assert(validCategories.includes(q.primary_category),q.id);
  assert(["easy","medium","hard"].includes(q.difficulty),q.id);
  assert(sources[q.source.id] && q.source.printed_pages && q.source.citation,q.id);
  assert(sources[q.teaching_guidelines.source_id],q.id);
  if(q.unit_id!=="I"){
    const p=q.source.primary_text_check;
    assert(p && sources[p.source_id] && p.printed_pages && p.chapter_reference && p.citation,q.id);
  }
  for(const ref of q.source.supplementary_refs) assert(sources[ref.id] && ref.printed_pages,q.id);
  assert(q.tags.length && q.session_exclusion_group && q.concept_group && q.teacher_review_required,q.id);
  assert(q.session_exclusion_group.startsWith(q.unit_id+":") && q.concept_group.startsWith(q.unit_id+":"),q.id);
  assert.equal(q.review_status,"stage2_content_checked_teacher_review_pending");
  assert(["stage1","stage2"].includes(q.batch),q.id);
  const c=Number(q.unit_id.slice(1));
  if(q.unit_id==="I") assert.equal(q.teaching_mode,"INTRO");
  else if(q.unit_id==="G") assert.equal(q.teaching_mode,"GENERAL");
  else {
    assert.deepEqual(q.chapter_scope,[c],q.id);
    assert.equal(q.teaching_mode,c===34?"CONTEXT":c>=37&&c<=41?"P":"TA",q.id);
    if(q.teaching_mode==="TA") assert(!["GRAMMAR","SYNTAX","LEXIS"].includes(q.primary_category),q.id);
  }
  if(q.chapter_scope.length){
    assert.equal(q.chapter_start,Math.min(...q.chapter_scope),q.id);
    assert.equal(q.chapter_end,Math.max(...q.chapter_scope),q.id);
    assert(q.source.chapter_reference,q.id);
  }
  counts[q.correct_index]++;
  for (const [obj,k] of [[units,q.unit_id],[categories,q.primary_category],[difficulty,q.difficulty],[batches,q.batch],[modes,q.teaching_mode]]) obj[k]=(obj[k]||0)+1;
  groups.add(q.session_exclusion_group);
}
assert.deepEqual(counts,[125,125,125,125]);
assert.deepEqual(difficulty,bank.stage10_review?{"easy":88,"medium":267,"hard":145}:{"easy":86,"medium":255,"hard":159});
assert.deepEqual(batches,{stage1:250,stage2:250});
assert.equal(modes.P,302);
assert.equal(modes.TA,132);
for(const u of unit_map){
  assert.equal(units[u.id],u.question_count,u.id);
  const ids=questions.filter(q=>q.unit_id===u.id).map(q=>Number(q.id.slice(-3))).sort((a,b)=>a-b);
  assert.deepEqual(ids,Array.from({length:u.question_count},(_,i)=>i+1),u.id);
}
console.log("PASS: "+questions.length+" questions; normalized unique IDs/prompts, curriculum modes, source references, options, original/new batches, ID sequence and correct-index distribution.");
console.table(units);
console.table(categories);
console.table(difficulty);
console.table(modes);
console.table(batches);
console.log("Correct-index positions (0–3):",counts);
console.log("Session exclusion groups:",groups.size);
