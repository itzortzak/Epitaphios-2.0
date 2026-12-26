import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {keyboardAction} from "../src/keyboard.mjs";
const root=new URL("../",import.meta.url);
const read=name=>fs.readFile(new URL(name,root));
const target=(...selectors)=>({closest:s=>selectors.includes(s)?{}:null});
const heading=target("main",".question-card","#screen-title");
const option=target("main",".question-card",".option:not(:disabled)",'.option[aria-pressed="true"]:not(:disabled)');
const header=target("button");
const report=target("main",".question-card","button");
const input=target("main",".question-card","input,textarea,select,[contenteditable]:not([contenteditable=false])");
const send=(key,t=heading,screen="game",phase="presenting",extra={})=>keyboardAction({key,target:t,...extra},screen,phase);
const cases=[
  ["select 1",send("1"),{type:"select",index:0}],
  ["select 4",send("4",option),{type:"select",index:3}],
  ["header excluded",send("2",header),null],
  ["report control excluded",send("3",report),null],
  ["input excluded",send("2",input),null],
  ["modifier excluded",send("2",heading,"game","presenting",{ctrlKey:true}),null],
  ["repeat excluded",send("2",heading,"game","presenting",{repeat:true}),null],
  ["composition excluded",send("2",heading,"game","presenting",{isComposing:true}),null],
  ["default handled",send("2",heading,"game","presenting",{defaultPrevented:true}),null],
  ["locked excluded",send("3",heading,"game","locked"),null],
  ["feedback excluded",send("3",heading,"game","feedback"),null],
  ["Enter heading",send("Enter"),{type:"primary"}],
  ["Enter selected option",send("Enter",option),{type:"primary"}],
  ["Enter native control",send("Enter",report),null],
  ["Escape main",send("Escape",heading),{type:"leave"}],
  ["Escape editable",send("Escape",input),null],
  ["Escape header",send("Escape",header),null],
  ["not game",send("2",heading,"help"),null]
];
for(const [name,actual,expected] of cases)assert.deepEqual(actual,expected,name);
const bank=await read("data/revised-stage10/questions.json");
assert.equal(createHash("sha256").update(bank).digest("hex"),"98c42f6ef2a0a41d4e3be8da8a7628ed6c73fee62ef97c38012834b8a246950d");
const css=(await read("release/style.css")).toString();
const defs=rule=>Object.fromEntries([...rule.matchAll(/--([\w-]+):\s*(#[\da-f]{3,6})\b/gi)].map(m=>[m[1],m[2]]));
const normal=defs(css.match(/:root\s*\{[^}]+\}/)[0]), high=defs(css.match(/\.high-contrast\s*\{[^}]+\}/)[0]);
const lum=hex=>{const h=hex.length===4?hex.slice(1).split("").map(x=>x+x).join(""):hex.slice(1);return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);};
const ratio=(a,b)=>{const [l,d]=[lum(a),lum(b)].sort((x,y)=>y-x);return (l+.05)/(d+.05);};
const pairs=[["ink","surface",4.5],["ink","canvas",4.5],["muted","surface",4.5],["muted","canvas",4.5],["muted","wash",4.5],["accent","surface",4.5],["accent","wash",4.5],["incorrect","surface",4.5],["incorrect","wash",4.5],["#fff","accent",4.5],["#fff","accent-hover",4.5],["focus","surface",3],["focus","canvas",3],["focus","wash",3]];
const results=[];
for(const [theme,palette] of [["normal",normal],["high",{...normal,...high}]])for(const [a,b,min] of pairs){const value=ratio(palette[a]??a,palette[b]??b);assert.ok(value>=min,theme+" "+a+"/"+b+" "+value);results.push({theme,pair:a+"/"+b,ratio:Number(value.toFixed(2)),min});}
console.log("PASS: "+cases.length+" keyboard cases, "+results.length+" contrast pairs, identical Stage 10 question bank SHA-256.");
console.log(JSON.stringify(results));
