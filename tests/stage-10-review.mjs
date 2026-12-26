import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const read=p=>readFileSync(new URL("../"+p,import.meta.url));
const parse=p=>JSON.parse(read(p));
const orig=parse("data/revised/questions.json"), current=parse("data/revised-stage10/questions.json"), rules=parse("data/revised-stage10/game-rules.json"), log=parse("docs/stage-10-revision-log.json");
const fields=new Set(["prompt","stimulus","options","explanation","difficulty"]);
const norm=s=>s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const words=s=>s.trim().split(/\s+/).length;
const raw=read("data/revised-stage10/questions.json");
assert.equal(createHash("sha256").update(raw).digest("hex"),rules.bank.sha256);
assert.equal(createHash("sha1").update("blob "+raw.length+"\0").update(raw).digest("hex"),rules.bank.github_blob_sha);
assert.equal(rules.bank.revision,"1.0.1-rc.2");
assert.deepEqual(current.sources,orig.sources);assert.deepEqual(current.unit_map,orig.unit_map);assert.deepEqual(current.stage9_review,orig.stage9_review);
assert.equal(current.questions.length,500);assert.equal(new Set(current.questions.map(q=>q.id)).size,500);assert.equal(new Set(current.questions.map(q=>norm(q.prompt))).size,500);
const records=new Map(log.changes.map(x=>[x.id,x])), distribution={easy:0,medium:0,hard:0},positions=[0,0,0,0];
let changed=0,metrics={prompt:0,stimulus:0,explanation:0,difficulty:0,correct_option:0,distractor_items:0,distractor_options:0};
for(let idx=0;idx<500;idx++){
 const a=orig.questions[idx],b=current.questions[idx];assert.equal(a.id,b.id);assert.deepEqual(Object.keys(a),Object.keys(b));
 for(const field of Object.keys(a))if(!fields.has(field))assert.deepEqual(a[field],b[field],b.id+" "+field);
 assert.equal(b.options.length,4);assert(b.options.every(s=>typeof s==="string"&&!!s.trim()));assert.equal(new Set(b.options.map(norm)).size,4,b.id);
 assert(words(b.options[b.correct_index])-Math.max(...b.options.filter((_,k)=>k!==b.correct_index).map(words))<4,b.id+" length cue");
 distribution[b.difficulty]++;positions[b.correct_index]++;
 const diff={};for(const f of fields)if(JSON.stringify(a[f])!==JSON.stringify(b[f]))diff[f]={before:a[f],after:b[f]};
 if(Object.keys(diff).length){changed++;assert.deepEqual(records.get(b.id)?.changes,diff,b.id);assert(records.get(b.id)?.reasons?.length);}
 else assert(!records.has(b.id),b.id);
 for(const f of ["prompt","stimulus","explanation","difficulty"])metrics[f]+=Number(a[f]!==b[f]);
 metrics.correct_option+=Number(a.options[a.correct_index]!==b.options[b.correct_index]);
 const d=a.options.filter((v,k)=>k!==a.correct_index&&v!==b.options[k]).length;metrics.distractor_options+=d;metrics.distractor_items+=Number(d>0);
}
assert.equal(changed,87);assert.equal(records.size,changed);assert.deepEqual(distribution,{easy:88,medium:267,hard:145});assert.deepEqual(positions,[125,125,125,125]);
assert.deepEqual(metrics,log.summary.changes_by_field);assert.deepEqual(current.stage10_review,log.summary);assert.equal(log.summary.reviewed_prompt_key_pairs,500);assert.equal(log.summary.automated_option_screened_items,500);assert(log.summary.human_review_pending&&log.summary.empirical_calibration_pending);
const audit=read("docs/stage-10-item-audit.csv").toString("utf8").trim().split(/\r?\n/);assert.equal(audit.length,501);
assert.equal(current.questions.filter(q=>q.unit_id==="K34").length,14);
assert.equal(new Set(current.questions.map(q=>q.session_exclusion_group)).size,275);
console.log("PASS: Stage 10: 500 review records, 87 targeted revisions, 226 distractor changes, 17 difficulty adjustments, immutable metadata and key positions, normalized uniqueness, correct bank fingerprint.");
