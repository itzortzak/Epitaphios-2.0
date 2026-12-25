import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const read=p=>readFileSync(new URL("../"+p,import.meta.url));
const parse=p=>JSON.parse(read(p));
const original=parse("data/questions.json"),beta=parse("data/beta/questions.json"),rules=parse("data/beta/game-rules.json"),alphaRules=parse("data/game-rules.json"),log=parse("docs/stage-6-revision-log.json");
const norm=s=>s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const byId=new Map(original.questions.map(q=>[q.id,q]));
const hash=b=>createHash("sha256").update(b).digest("hex");
const gitHash=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const counts=(qs,k)=>Object.fromEntries([...new Set(qs.map(q=>q[k]))].sort().map(v=>[v,qs.filter(q=>q[k]===v).length]));
const words=s=>s.trim().split(/\s+/u).length;
const gap=q=>words(q.options[q.correct_index])-Math.max(...q.options.filter((_,i)=>i!==q.correct_index).map(words));
test("Alpha remains intact, Beta bytes and both fingerprints match",()=>{
  assert.equal(hash(read("data/questions.json")),alphaRules.bank.sha256);
  const bytes=read("data/beta/questions.json");assert.equal(hash(bytes),rules.bank.sha256);
  assert.equal(gitHash(bytes),rules.bank.github_blob_sha);assert.equal(rules.bank.revision,"0.6.0-beta");
  const comparable=structuredClone(rules);comparable.bank=structuredClone(alphaRules.bank);assert.deepEqual(comparable,alphaRules);
});
test("500 stable IDs, four distinct options, stable teaching distribution and correct index",()=>{
  assert.equal(beta.questions.length,500);assert.equal(new Set(beta.questions.map(q=>norm(q.prompt))).size,500);
  for(const q of beta.questions){
    const a=byId.get(q.id);assert(a);assert.equal(q.options.length,4);assert.equal(new Set(q.options.map(norm)).size,4);
    for(const k of ["unit_id","teaching_mode","primary_category","difficulty","correct_index","session_exclusion_group","concept_group","batch","review_status","teacher_review_required"])assert.deepEqual(q[k],a[k],q.id+" "+k);
    assert(q.teacher_review_required&&q.source.citation&&q.explanation);
  }
  for(const k of ["unit_id","teaching_mode","primary_category","difficulty","correct_index"])assert.deepEqual(counts(beta.questions,k),counts(original.questions,k));
});
test("chapter 34 excluded from all core question scope, related chapter and primary reference",()=>{
  const core=beta.questions.filter(q=>q.teaching_mode!=="CONTEXT");assert.equal(core.length,486);
  assert.equal(beta.questions.filter(q=>q.teaching_mode==="CONTEXT").length,14);
  for(const q of core){
    assert(!q.chapter_scope.includes(34)&&!(q.related_chapters??[]).includes(34),q.id);
    assert(!/(?:^|[^\d])2\.34(?:[^\d]|$)/.test(q.source.primary_text_check?.chapter_reference??""),q.id);
    assert(!/\b34\b/.test(q.prompt+" "+q.options[q.correct_index]),q.id);
  }
});
test("all 74 prominent word-length outliers addressed; report actual remaining cue imbalance",()=>{
  const before=original.questions,after=beta.questions;
  assert.equal(before.filter(q=>gap(q)>=4).length,74);assert.equal(after.filter(q=>gap(q)>=4).length,0);
  assert.equal(before.filter(q=>gap(q)>0).length,268);assert.equal(after.filter(q=>gap(q)>0).length,216);
  assert.deepEqual(beta.stage6_review.metrics,log.metrics);
});
test("80 exact question-level changes tracked; log matches original and revised fields",()=>{
  const edited=beta.questions.filter(q=>JSON.stringify(q)!==JSON.stringify(byId.get(q.id)));
  assert.equal(edited.length,80);assert.equal(log.changes.length,80);assert.equal(beta.stage6_review.revised_items,80);
  const logged=new Map(log.changes.map(e=>[e.id,e]));
  for(const q of edited){
    const prior=byId.get(q.id),e=logged.get(q.id);assert(e&&e.reasons.length);
    const keys=new Set([...Object.keys(prior),...Object.keys(q)]);const expected=[...keys].filter(k=>JSON.stringify(prior[k])!==JSON.stringify(q[k]));
    assert.deepEqual(Object.keys(e.fields).sort(),expected.sort(),q.id);
    for(const k of expected){assert.deepEqual(e.fields[k].before,prior[k]??null);assert.deepEqual(e.fields[k].after,q[k]??null);}
  }
  assert(beta.stage6_review.human_review_pending);
});
