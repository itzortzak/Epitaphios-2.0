import assert from "node:assert/strict";
import fs from "node:fs";
import {createHash} from "node:crypto";
const read=p=>fs.readFileSync(new URL("../"+p,import.meta.url));
const json=p=>JSON.parse(read(p));
const old=json("data/revised-stage10/questions.json"), current=json("data/revised-stage14/questions.json"), rules=json("data/revised-stage14/game-rules.json"),log=json("docs/stage-14-language-review.json");
assert.equal(createHash("sha256").update(read("data/revised-stage10/questions.json")).digest("hex"),"98c42f6ef2a0a41d4e3be8da8a7628ed6c73fee62ef97c38012834b8a246950d");
assert.equal(createHash("sha256").update(read("data/revised-stage14/questions.json")).digest("hex"),rules.bank.sha256);
assert.equal(current.questions.length,500);assert.equal(log.changes.length,113);
const changes=new Map(log.changes.map(x=>[x.id,x]));
const sourceChanges=new Map(json("docs/stage-7-source-review.json").changes.map(x=>[x.id,x.fields]));
assert.equal(sourceChanges.size,2);
const pedagogicalChanges=new Map(json("docs/stage-8-pedagogical-review.json").changes.map(x=>[x.id,x.fields]));
assert.equal(pedagogicalChanges.size,14);
const finalChanges=new Map(json("docs/stage-9-final-review.json").changes.map(x=>[x.id,x.fields]));
assert.equal(finalChanges.size,2);
for(let i=0;i<500;i++){let a=old.questions[i],b=current.questions[i],d=changes.get(a.id);assert.equal(a.id,b.id);if(d){for(let [k,v] of Object.entries(d.fields)){assert.ok(["prompt","options","explanation"].includes(k));assert.deepEqual(a[k],v.before);a={...a,[k]:v.after};}}for(const [k,v] of Object.entries(sourceChanges.get(a.id)??{})){assert.equal(k,"source");assert.deepEqual(a[k],v.before);a={...a,[k]:v.after};}for(const [k,v] of Object.entries(pedagogicalChanges.get(a.id)??{})){assert.ok(["prompt","options","explanation"].includes(k));assert.deepEqual(a[k],v.before);a={...a,[k]:v.after};}for(const [k,v] of Object.entries(finalChanges.get(a.id)??{})){assert.ok(["prompt","options","explanation"].includes(k));assert.deepEqual(a[k],v.before);a={...a,[k]:v.after};}assert.deepEqual(a,b);assert.equal(new Set(b.options).size,4);}
console.log("PASS: original Stage 10 unchanged; 500 IDs and metadata preserved; 113 documented language changes; 2 Stage 7 source-only changes; 14 Stage 8 pedagogical changes; 2 Stage 9 final changes.");

const q=id=>current.questions.find(x=>x.id===id);
assert.match(q("EPT-K38-035").explanation,/οἰκειοτέρᾳ/);
assert.equal(q("EPT-K39-008").options[q("EPT-K39-008").correct_index],"Δεν καταπονούνται προκαταβολικά και δεν υστερούν σε τόλμη");

assert.match(q("EPT-K40-004").explanation,/παραδοχή της φτώχειας/);
assert.equal(q("EPT-K40-015").options[q("EPT-K40-015").correct_index],"Στην εμπιστοσύνη που απορρέει από την ελευθερία");
assert.match(q("EPT-K41-055").explanation,/ἡ δύναμις/);

assert.match(q("EPT-K43-017").options[q("EPT-K43-017").correct_index],/Αναδίπλωση/);
