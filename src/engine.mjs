/**
 * Epitaphios 2.0 — Stage 4 engine, v0.4.1.
 * Browser/Node ES module. No DOM, network, dependencies or global timers.
 * The UI must use view() rather than the serialized internal state.
 * All timing uses an explicit millisecond clock (default Date.now()).
 */
export const ENGINE_VERSION = "0.4.1";
export const DIFF = Object.freeze(["easy","medium","hard"]);
export const MODES = Object.freeze(["practice","challenge","classroom"]);
export const CATEGORIES = Object.freeze(["INTRO","CONTENT","INTERPRETATION","LEXIS","GRAMMAR","SYNTAX","RHETORIC","CRITICAL","SYNTHESIS"]);
export const groupKey = q => q.session_exclusion_group ? "group:"+q.session_exclusion_group : "id:"+q.id;
const conceptKey = q => q.concept_group || groupKey(q);
const assert = (ok,msg) => {if(!ok) throw new Error(msg);};
const copy = x => JSON.parse(JSON.stringify(x));
const freeze = x => {if(x && typeof x==="object"&&!Object.isFrozen(x)){for(const v of Object.values(x))freeze(v);Object.freeze(x);}return x;};
const equal = (a,b) => JSON.stringify(a)===JSON.stringify(b);
const integer = (x,min=0,max=Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(x)&&x>=min&&x<=max;
const nonempty = s => typeof s==="string"&&s.trim().length>0;
const percentage = (n,d) => d ? Math.round(n*1000/d)/10 : null;
const normalize = s => s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const crcSeed = seed => {assert(integer(seed,0,0xffffffff),"Μη έγκυρο seed.");return seed>>>0;};
const freshSeed = () => globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
const clock = value => {assert(integer(value),"Μη έγκυρη χρονική στιγμή.");return value;};
const bytesOf = input => typeof input==="string" ? new TextEncoder().encode(input) :
  input instanceof ArrayBuffer ? new Uint8Array(input) :
  ArrayBuffer.isView(input) ? new Uint8Array(input.buffer,input.byteOffset,input.byteLength) : null;
export async function sha256(input){
  const bytes=bytesOf(input); assert(bytes,"Απαιτούνται bytes της τράπεζας.");
  assert(globalThis.crypto?.subtle,"Απαιτείται Web Crypto (HTTPS ή localhost).");
  return Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",bytes)),n=>n.toString(16).padStart(2,"0")).join("");
}
export function seededRandom(seed){
  let state=crcSeed(seed);
  return ()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
}
export function shuffled(items,random){
  const xs=[...items];for(let i=xs.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[xs[i],xs[j]]=[xs[j],xs[i]];}return xs;
}
const matches = (q,s) => (!s.difficulty||q.difficulty===s.difficulty)&&(!s.teaching_mode||q.teaching_mode===s.teaching_mode);
export const groupCount = pool => new Set(pool.map(groupKey)).size;

/** Exact maximum matching. Soft preference is not a hard quota. */
export function matchSlots(pool,slots,{seed=1,recent=[],missed=[],practice=false,blocked=[]}={}){
  const random=seededRandom(seed),rec=new Set(recent),miss=new Set(missed),ban=new Set(blocked);
  const pref=q=>(practice&&!miss.has(q.id)?2:0)+(rec.has(q.id)?1:0);
  const usable=pool.filter(q=>!ban.has(groupKey(q)));
  if(groupCount(usable)<slots.length)return null;
  const rows=slots.map(s=>shuffled(usable.filter(q=>matches(q,s)),random).sort((a,b)=>pref(a)-pref(b)));
  const adjacency=rows.map(row=>{
    const groups=new Map();for(const q of row)if(!groups.has(groupKey(q)))groups.set(groupKey(q),q);return groups;
  });
  const owner=new Map(),assignment=Array(slots.length).fill(null);
  const augment=(i,seen)=>{
    for(const [g,q] of adjacency[i]){
      if(seen.has(g))continue;seen.add(g);
      if(!owner.has(g)||augment(owner.get(g),seen)){owner.set(g,i);assignment[i]=q;return true;}
    }
    return false;
  };
  for(const i of slots.map((_,i)=>i).sort((a,b)=>adjacency[a].size-adjacency[b].size)){
    if(!augment(i,new Set()))return null;
  }
  // Soft concept diversity, never giving up the complete matching or a better priority.
  const used=new Set(assignment.map(groupKey)),counts=new Map();
  for(const q of assignment)counts.set(conceptKey(q),(counts.get(conceptKey(q))||0)+1);
  assignment.forEach((q,i)=>{
    if(counts.get(conceptKey(q))<=1)return;
    const a=rows[i].find(c=>(groupKey(c)===groupKey(q)||!used.has(groupKey(c)))&&!counts.get(conceptKey(c))&&pref(c)<=pref(q));
    if(a){used.delete(groupKey(q));used.add(groupKey(a));counts.set(conceptKey(q),counts.get(conceptKey(q))-1);counts.set(conceptKey(a),1);assignment[i]=a;}
  });
  return assignment.map((question,i)=>({slot:{...slots[i]},question,group:groupKey(question)}));
}

function validateRules(r){
  assert(r?.design_version==="0.3.0"&&r.project==="Epitaphios 2.0"&&r.bank?.schema_version==="1.1","Μη συμβατή έκδοση κανόνων.");
  assert(r.bank.expected_count===500&&r.bank.correct_index_base===0&&/^[a-f0-9]{64}$/.test(r.bank.sha256),"Μη έγκυρη προδιαγραφή τράπεζας.");
  assert(equal(r.bank.default_eligible_modes,["INTRO","P","TA","GENERAL"])&&r.bank.optional_context_mode==="CONTEXT"&&equal(r.bank.optional_context_units,["K34"]),"Μη έγκυρη βασική ύλη.");
  assert(equal(r.selection.strict_scope_filters,["unit_id","primary_category","teaching_mode","difficulty"]),"Μη έγκυρα φίλτρα.");
  assert(equal(r.mode.practice.length_options,[5,10,15,20])&&r.mode.practice.default_length===10&&r.mode.practice.timer===false,"Μη έγκυρη Μελέτη.");
  assert(equal(r.mode.challenge.length_options,[6,9,12])&&r.mode.challenge.default_length===12&&equal(r.mode.classroom.questions_per_team_options,[4,6,8])&&equal(r.mode.classroom.team_count_options,[2,3,4])&&r.mode.classroom.default_teams===2&&r.mode.classroom.default_questions_per_team===6,"Μη έγκυρα μεγέθη.");
  for(const [kind,lens,templates] of [["challenge",r.mode.challenge.length_options,r.mode.challenge.default_scope_slot_templates],["classroom",r.mode.classroom.questions_per_team_options,r.mode.classroom.default_scope_round_templates]]){
    const cfg=r.mode[kind];
    assert(equal(cfg.timer_options_seconds,[0,30,45,60,90])&&cfg.default_timer_seconds===0,"Μη έγκυρο χρονόμετρο.");
    for(const n of lens){
      const t=templates[n];assert(Array.isArray(t)&&t.length===n&&t.every(s=>DIFF.includes(s.difficulty)&&r.bank.default_eligible_modes.includes(s.teaching_mode))&&equal(t.map(s=>s.difficulty),cfg.difficulty_templates[n]),"Μη έγκυρο πρότυπο θέσεων.");
    }
  }
  assert(equal(r.scoring.base_points,{easy:100,medium:150,hard:200})&&r.scoring.two_options_multiplier===0.6&&r.scoring.speed_bonus===0&&r.scoring.wrong_points===0&&r.scoring.pass_points===0&&r.scoring.timeout_points===0&&r.scoring.practice_points===0,"Μη έγκυρη βαθμολογία.");
  assert(r.mode.challenge.aids.two_options===1&&r.mode.challenge.aids.swap===1&&r.mode.classroom.aids_per_team.two_options===1&&r.mode.classroom.aids_per_team.swap===0,"Μη έγκυρα βοηθήματα.");
  assert(r.bank.require_explicit_provisional_pilot===true&&r.progress.data_version===1,"Μη έγκυρη προδιαγραφή διάθεσης ή προόδου.");
  return r;
}
/** The exact bank bytes are hashed before parsing; a modified bank cannot start. */
export async function verifyBank(input,rules){
  validateRules(rules);
  const raw=bytesOf(input);assert(raw,"Απαιτούνται bytes τράπεζας.");
  const bytes=raw.slice();
  const hash=await sha256(bytes);assert(hash===rules.bank.sha256,"Ασυμφωνία SHA-256 τράπεζας.");
  const bank=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  assert(bank.schema_version===rules.bank.schema_version&&bank.correct_index_base===0&&bank.status===rules.bank.status&&bank.question_count===rules.bank.expected_count&&Array.isArray(bank.questions)&&bank.questions.length===rules.bank.expected_count,"Μη συμβατή τράπεζα.");
  assert(Array.isArray(bank.unit_map)&&bank.unit_map.length===15&&new Set(bank.unit_map.map(u=>u.id)).size===15,"Μη συμβατός χάρτης ενότητας.");
  const units=new Map(bank.unit_map.map(u=>[u.id,u])),ids=new Set(),prompts=new Set(),counts=new Map();
  for(const q of bank.questions){
    const u=units.get(q.unit_id);
    assert(nonempty(q.id)&&!ids.has(q.id)&&u&&u.teaching_mode===q.teaching_mode&&DIFF.includes(q.difficulty)&&CATEGORIES.includes(q.primary_category)&&nonempty(q.prompt)&&!prompts.has(normalize(q.prompt))&&nonempty(q.explanation)&&nonempty(q.source?.citation)&&nonempty(q.source?.id)&&bank.sources[q.source.id]&&Array.isArray(q.options)&&q.options.length===4&&q.options.every(nonempty)&&new Set(q.options.map(normalize)).size===4&&integer(q.correct_index,0,3)&&nonempty(q.session_exclusion_group)&&nonempty(q.concept_group)&&q.teacher_review_required===true&&q.review_status===rules.bank.status,"Μη έγκυρη ερώτηση: "+q.id);
    if(q.teaching_mode==="TA")assert(!["GRAMMAR","SYNTAX","LEXIS"].includes(q.primary_category),"Ερώτηση εκτός μεταφρασμένης ύλης.");
    ids.add(q.id);prompts.add(normalize(q.prompt));counts.set(q.unit_id,(counts.get(q.unit_id)||0)+1);
  }
  for(const u of bank.unit_map)assert(counts.get(u.id)===u.question_count,"Ασυμφωνία ενότητας.");
  assert(bank.questions.filter(q=>rules.bank.default_eligible_modes.includes(q.teaching_mode)).length===rules.bank.default_eligible_count,"Ασυμφωνία βασικής ύλης.");
  return {bank:freeze(bank),hash};
}

const slotsFor=(r,mode,n,teams,full)=>{
  if(mode==="practice")return Array.from({length:n},()=>({}));
  const cfg=r.mode[mode],template=full?(mode==="classroom"?cfg.default_scope_round_templates[n]:cfg.default_scope_slot_templates[n]):cfg.difficulty_templates[n].map(difficulty=>({difficulty}));
  return mode==="classroom"?template.flatMap((s,round)=>Array.from({length:teams},(_,team)=>({...s,round,team}))):template.map(s=>({...s}));
};
const countsOf = slots => Object.fromEntries(DIFF.map(d=>[d,slots.filter(s=>s.difficulty===d).length]));
const filteredCounts = (slots,teams) => countsOf(teams>0?slots.filter(s=>s.team===0):slots);
const maxPoints = (r,slots,mode,team=null) => mode==="practice"?0:slots.filter(s=>team===null||s.team===team).reduce((sum,s)=>sum+r.scoring.base_points[s.difficulty],0);
const isFull = settings => !settings.includeContext&&Object.values(settings.filters).every(xs=>xs.length===0);
const modeLengths=(r,mode)=>mode==="classroom"?r.mode.classroom.questions_per_team_options:r.mode[mode].length_options;

function settingsFor(bank,r,input={}){
  assert(input&&typeof input==="object"&&!Array.isArray(input),"Μη έγκυρες ρυθμίσεις.");
  const mode=input.mode??"practice";assert(MODES.includes(mode),"Άγνωστος τρόπος παιχνιδιού.");
  const cfg=r.mode[mode],length=input.length??(mode==="classroom"?cfg.default_questions_per_team:cfg.default_length);
  assert(modeLengths(r,mode).includes(length),"Μη έγκυρο πλήθος ερωτήσεων.");
  const teams=mode==="classroom"?(input.teams??cfg.default_teams):1;
  assert(mode!=="classroom"||cfg.team_count_options.includes(teams),"Μη έγκυρο πλήθος ομάδων.");
  assert(mode==="classroom"||input.teams===undefined||input.teams===1,"Ομάδες μόνο στη Συνεργατική τάξη.");
  const timerSeconds=input.timerSeconds??0;assert(mode==="practice"?timerSeconds===0:cfg.timer_options_seconds.includes(timerSeconds),"Μη έγκυρος χρόνος.");
  const includeContext=input.includeContext??false;assert(typeof includeContext==="boolean","Η προαιρετική ύλη απαιτεί ρητή επιλογή.");
  const raw=input.filters??{};assert(raw&&typeof raw==="object"&&!Array.isArray(raw),"Μη έγκυρα φίλτρα.");
  const domains={unit_id:bank.unit_map.map(u=>u.id),primary_category:CATEGORIES,teaching_mode:[...r.bank.default_eligible_modes,"CONTEXT"],difficulty:DIFF};
  for(const k of Object.keys(raw))assert(Object.hasOwn(domains,k),"Άγνωστο φίλτρο: "+k);
  const filters={};
  for(const [k,allowed] of Object.entries(domains)){
    const xs=raw[k]??[];assert(Array.isArray(xs)&&xs.every(x=>allowed.includes(x)),"Μη έγκυρες τιμές φίλτρου: "+k);
    filters[k]=allowed.filter(x=>xs.includes(x));
  }
  return {mode,length,teams,timerSeconds,includeContext,filters};
}
function poolFor(qs,r,settings){
  return qs.filter(q=>(r.bank.default_eligible_modes.includes(q.teaching_mode)||(settings.includeContext&&q.teaching_mode===r.bank.optional_context_mode))&&Object.entries(settings.filters).every(([k,xs])=>!xs.length||xs.includes(q[k])));
}
function mixedTemplates(r,s,n){
  const full=isFull(s),original=slotsFor(r,s.mode,n,s.teams,full);
  // Every full-scope template is feasible for this verified bank. If a later
  // caller still needs a mixed alternative, preserve its mode per position;
  // try the smallest one-round changes only, never relax the mode quota.
  const rounds=s.mode==="classroom"?original.filter(x=>x.team===0).map(({difficulty,teaching_mode})=>({difficulty,...(teaching_mode?{teaching_mode}:{})})):original;
  const expand=rs=>s.mode==="classroom"?rs.flatMap((x,round)=>Array.from({length:s.teams},(_,team)=>({...x,round,team}))):rs;
  if(full){
    return rounds.flatMap((_,i)=>DIFF.filter(d=>d!==rounds[i].difficulty).map(d=>expand(rounds.map((x,j)=>j===i?{...x,difficulty:d}:x))));
  }
  const target=DIFF.map(d=>rounds.filter(x=>x.difficulty===d).length),candidates=[];
  for(let easy=0;easy<=n;easy++)for(let medium=0;medium<=n-easy;medium++){
    const counts=[easy,medium,n-easy-medium],distance=counts.reduce((sum,c,i)=>sum+Math.abs(c-target[i]),0);
    if(distance)candidates.push({counts,distance});
  }
  candidates.sort((a,b)=>a.distance-b.distance||b.counts[0]-a.counts[0]||b.counts[1]-a.counts[1]);
  return candidates.map(c=>expand(DIFF.flatMap((difficulty,i)=>Array.from({length:c.counts[i]},()=>({difficulty})))));
}
const resultPoints=(r,mode,d,outcome,assisted)=>mode==="practice"||outcome!=="correct"?0:Math.round(r.scoring.base_points[d]*(assisted?r.scoring.two_options_multiplier:1));
const perm=(seed,index,salt=0)=>shuffled([0,1,2,3],seededRandom((seed+Math.imul(index+1,0x9e3779b9)+salt)>>>0));
const uuid=()=>Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");

/** A verified, isolated engine instance. Session/offer handles are opaque. */
export async function createEngine(bankBytes,rulesInput){
  const r=freeze(validateRules(copy(rulesInput))),{bank,hash}=await verifyBank(bankBytes,r);
  // The Stage 3 rule stores labels as a comma-separated string. Normalize once.
  const teamLabels=typeof r.progress.team_labels==="string"?r.progress.team_labels.split(",").map(x=>x.trim()):r.progress.team_labels;
  assert(equal(teamLabels,["Α","Β","Γ","Δ"]),"Μη έγκυρες ετικέτες ομάδων.");
  const qs=bank.questions,byId=new Map(qs.map(q=>[q.id,q])),offers=new WeakMap(),sessions=new WeakMap();
  const session=h=>{const s=sessions.get(h);assert(s,"Άγνωστη συνεδρία.");return s;};
  const current=s=>s.slots[s.cursor];
  const team=s=>current(s)?.slot.team??0;
  const aid=s=>s.aids[team(s)];
  const time=(s,now)=>{const t=Math.max(clock(now),s.lastNow);s.lastNow=t;return t;};
  const toHandle=s=>{const h=Object.freeze({id:s.id});sessions.set(h,s);return h;};
  const getQ=s=>byId.get(current(s)?.id);
  const makeAid=mode=>({twoOptions:mode==="practice"?0:1,swap:mode==="challenge"?1:0});
  const isPending=s=>s.phase==="presenting";
  const completeResult=(s,kind,now)=>{
    const x=current(s),q=getQ(s);
    if(!isPending(s)||x.result)return false;
    if(s.deadline!==null&&now>=s.deadline)kind="timeout";
    if(kind==="answer"){
      if(!integer(s.selected,0,3)||x.removed.includes(s.selected))return false;
    }else if(!["pass","timeout"].includes(kind))return false;
    const outcome=kind==="answer"?(s.selected===q.correct_index?"correct":"wrong"):kind;
    x.result={outcome,selected:kind==="answer"?s.selected:null,points:resultPoints(r,s.settings.mode,q.difficulty,outcome,x.assisted),at:now};
    s.selected=null;s.deadline=null;s.phase=s.settings.mode==="classroom"?"locked":"feedback";return true;
  };
  const tickState=(s,now)=>{
    const t=time(s,now);
    if(isPending(s)&&s.deadline!==null&&t>=s.deadline)return completeResult(s,"timeout",t);
    return false;
  };
  const active=(s,now)=>{tickState(s,now);return isPending(s);};
  const beginSlot=(s,now)=>{
    s.selected=null;s.deadline=null;
    if(s.settings.mode==="classroom"&&s.settings.timerSeconds)s.phase="awaiting_start";
    else {s.phase="presenting";s.deadline=s.settings.timerSeconds?now+s.settings.timerSeconds*1000:null;}
  };
  const availableSwap=s=>{
    const x=current(s);
    if(!isPending(s)||s.settings.mode!=="challenge"||!aid(s)?.swap||x.assisted||x.swapped)return null;
    return matchSlots(poolFor(qs,r,s.settings),[x.slot],{seed:(s.seed+s.cursor+907)>>>0,blocked:[...s.slots.map(v=>v.group),...s.retired.map(v=>v.group)]})?.[0]??null;
  };
  function prepare(input={},history={},seed=freshSeed()){
    seed=crcSeed(seed);const s=settingsFor(bank,r,input),pool=poolFor(qs,r,s),capacity=groupCount(pool),full=isFull(s),optionMap=new Map();
    const historyRecord=history&&typeof history==="object"?history:{};
    const preference={seed,recent:Array.isArray(historyRecord.recent)?historyRecord.recent.flat().filter(x=>typeof x==="string"):[],missed:Array.isArray(historyRecord.missed)?historyRecord.missed.filter(x=>typeof x==="string"):[],practice:s.mode==="practice"};
    const options=[];
    function add(kind,n,slots,matched){
      const id=kind+"-"+n;optionMap.set(id,{kind,n,slots,matched});
      options.push({id,kind,length:n,total:slots.length,difficultyCounts:s.mode==="practice"?countsOf(matched.map(x=>({difficulty:x.question.difficulty}))):filteredCounts(slots,s.mode==="classroom"?s.teams:0),maxPoints:maxPoints(r,slots,s.mode,s.mode==="classroom"?0:null),requiresConfirmation:kind!=="strict"});
    }
    const strictSlots=slotsFor(r,s.mode,s.length,s.teams,full),strict=matchSlots(pool,strictSlots,preference);
    if(strict)add("strict",s.length,strictSlots,strict);
    else if(capacity){
      const shorter=s.mode==="practice"?Array.from({length:Math.min(capacity,s.length-1)},(_,i)=>i+1).reverse():modeLengths(r,s.mode).filter(n=>n<s.length).sort((a,b)=>b-a);
      for(const n of shorter){const slots=slotsFor(r,s.mode,n,s.teams,full),m=matchSlots(pool,slots,preference);if(m){add("shorter",n,slots,m);break;}}
      if(s.mode!=="practice"){
        const lengths=[s.length,...shorter];
        outer:for(const n of lengths){
          if(n*s.teams>capacity)continue;
          if(n!==s.length&&options.some(o=>o.length===n))continue;
          for(const slots of mixedTemplates(r,s,n)){
            const m=matchSlots(pool,slots,preference);if(m){add("mixed",n,slots,m);break outer;}
          }
        }
      }
    }
    const warning=strict?null:options.length?"Η ζητούμενη σύνθεση δεν είναι εφικτή. Απαιτείται ρητή αποδοχή εναλλακτικής.":"Δεν βρέθηκε εφικτή σύνθεση με τα φίλτρα. Άλλαξε τις ρυθμίσεις ή επίλεξε Μελέτη.";
    const offer=freeze({settings:copy(s),seed,poolCount:pool.length,capacity,fullScope:full,options,warning});
    offers.set(offer,{settings:s,seed,optionMap});return offer;
  }
  function start(offer,optionId,{acceptAlternative=false,pilotApproved=false,now=Date.now()}={}){
    const p=offers.get(offer);assert(p,"Άγνωστη προσφορά σύνθεσης.");
    const chosen=p.optionMap.get(optionId??"strict-"+p.settings.length);assert(chosen,"Δεν υπάρχει επιλεγμένη εφικτή σύνθεση.");
    assert(chosen.kind==="strict"||acceptAlternative===true,"Απαιτείται ρητή αποδοχή της εναλλακτικής.");
    assert(pilotApproved===true,"Απαιτείται ρητή έγκριση της προσωρινής πιλοτικής χρήσης.");
    const t=clock(now),s={version:1,engineVersion:ENGINE_VERSION,bankHash:hash,id:"EPT-"+uuid(),settings:copy(p.settings),seed:p.seed,accepted:{kind:chosen.kind,length:chosen.n,confirmed:chosen.kind!=="strict"},provisionalPilot:true,started:t,lastNow:t,ended:null,cursor:0,phase:"presenting",deadline:null,selected:null,retired:[],
      slots:chosen.matched.map((e,i)=>({id:e.question.id,group:e.group,slot:copy(e.slot),order:perm(p.seed,i),removed:[],assisted:false,swapped:false,result:null})),
      aids:Array.from({length:p.settings.teams},()=>makeAid(p.settings.mode))};
    beginSlot(s,t);return toHandle(s);
  }
  function startQuestion(h,now=Date.now()){
    const s=session(h);if(tickState(s,now)||s.phase!=="awaiting_start")return false;const t=s.lastNow;
    s.phase="presenting";s.deadline=t+s.settings.timerSeconds*1000;return true;
  }
  function select(h,displayedIndex,now=Date.now()){
    const s=session(h);if(!active(s,now)||!integer(displayedIndex,0,3))return false;
    const x=current(s),i=x.order[displayedIndex];if(x.removed.includes(i))return false;s.selected=i;return true;
  }
  function commit(h,now=Date.now()){
    const s=session(h);if(!active(s,now))return false;return completeResult(s,"answer",s.lastNow);
  }
  function pass(h,now=Date.now()){
    const s=session(h);if(!active(s,now))return false;return completeResult(s,"pass",s.lastNow);
  }
  function reveal(h,now=Date.now()){
    const s=session(h);if(tickState(s,now)||s.phase!=="locked")return false;s.phase="feedback";return true;
  }
  function advance(h,now=Date.now()){
    const s=session(h);if(tickState(s,now)||s.phase!=="feedback")return false;const t=s.lastNow;
    if(s.cursor+1===s.slots.length){s.phase="complete";s.ended=t;return true;}
    s.cursor++;beginSlot(s,t);return true;
  }
  function twoOptions(h,now=Date.now()){
    const s=session(h);if(!active(s,now)||!aid(s)?.twoOptions||current(s).assisted||current(s).swapped)return false;
    const x=current(s),q=getQ(s);
    x.removed=shuffled([0,1,2,3].filter(i=>i!==q.correct_index),seededRandom((s.seed+s.cursor*31+573)>>>0)).slice(0,2);
    x.assisted=true;aid(s).twoOptions--;if(x.removed.includes(s.selected))s.selected=null;return true;
  }
  function swap(h,now=Date.now()){
    const s=session(h);if(!active(s,now))return false;
    const next=availableSwap(s);if(!next)return false;
    const x=current(s);s.retired.push({id:x.id,group:x.group,index:s.cursor});
    x.id=next.question.id;x.group=next.group;x.order=perm(s.seed,s.cursor,4321);x.swapped=true;x.removed=[];s.selected=null;aid(s).swap--;
    s.deadline=s.settings.timerSeconds?s.lastNow+s.settings.timerSeconds*1000:null;return true;
  }
  const visible=(s,x,i)=>!!x.result&&(i<s.cursor||s.phase==="feedback"||s.phase==="complete");
  const entryReview=(s,x,i)=>{
    const q=byId.get(x.id),answer=x.result;
    return {id:q.id,unitId:q.unit_id,unitName:q.unit_name,category:q.primary_category,difficulty:q.difficulty,chapterReference:q.source.chapter_reference??null,prompt:q.prompt,stimulus:q.stimulus??null,options:x.order.map((o,j)=>({displayedIndex:j,text:q.options[o],removed:x.removed.includes(o)})),selectedDisplayedIndex:answer.selected===null?null:x.order.indexOf(answer.selected),correctDisplayedIndex:x.order.indexOf(q.correct_index),correctAnswer:q.options[q.correct_index],explanation:q.explanation,citation:q.source.citation,team:x.slot.team??null,round:x.slot.round??null,outcome:answer.outcome,assisted:x.assisted,swapped:x.swapped,points:answer.points,position:i+1};
  };
  function summaryOf(s,teamNumber=null){
    assert(teamNumber===null||(s.settings.mode==="classroom"&&integer(teamNumber,0,s.settings.teams-1)),"Άγνωστη ομάδα.");
    const xs=s.slots.map((x,i)=>({x,i})).filter(({x})=>teamNumber===null||x.slot.team===teamNumber);
    const done=xs.filter(({x,i})=>visible(s,x,i)),correct=done.filter(({x})=>x.result.outcome==="correct").length,free=done.filter(({x})=>!x.assisted);
    const points=done.reduce((sum,{x})=>sum+x.result.points,0),max=maxPoints(r,xs.map(({x})=>({difficulty:byId.get(x.id).difficulty})),s.settings.mode);
    const breakdown={units:{},categories:{}};
    for(const {x} of done){const q=byId.get(x.id);for(const [obj,k] of [[breakdown.units,q.unit_id],[breakdown.categories,q.primary_category]]){const v=obj[k]??={done:0,correct:0};v.done++;if(x.result.outcome==="correct")v.correct++;}}
    return {total:xs.length,done:done.length,correct,wrong:done.filter(({x})=>x.result.outcome==="wrong").length,pass:done.filter(({x})=>x.result.outcome==="pass").length,timeout:done.filter(({x})=>x.result.outcome==="timeout").length,points,max,scorePercent:percentage(points,max),accuracy:percentage(correct,done.length),unassistedAccuracy:percentage(free.filter(({x})=>x.result.outcome==="correct").length,free.length),unassistedDone:free.length,breakdown};
  }
  function summarize(h,teamNumber=null){return summaryOf(session(h),teamNumber);}
  function standings(h){
    const s=session(h);if(s.settings.mode!=="classroom")return [];
    const rows=Array.from({length:s.settings.teams},(_,i)=>({team:i,label:teamLabels[i],...summaryOf(s,i)}));
    return rows.map(a=>({...a,rank:s.phase==="complete"?1+rows.filter(b=>b.points>a.points).length:null}));
  }
  function view(h,now=Date.now()){
    const s=session(h);tickState(s,now);const x=current(s),q=getQ(s);
    const base={id:s.id,mode:s.settings.mode,phase:s.phase,position:s.cursor+1,total:s.slots.length,team:x.slot.team??null,teamLabel:x.slot.team===undefined?null:teamLabels[x.slot.team],round:x.slot.round===undefined?null:x.slot.round+1,timerSeconds:s.settings.timerSeconds,remainingSeconds:s.deadline===null?null:Math.max(0,Math.ceil((s.deadline-s.lastNow)/1000)),summary:summaryOf(s),standings:standings(h)};
    if(s.phase==="complete"||s.phase==="awaiting_start")return base;
    if(s.phase==="feedback")return {...base,feedback:entryReview(s,x,s.cursor)};
    return {...base,question:{id:q.id,unitName:q.unit_name,category:q.primary_category,difficulty:q.difficulty,prompt:q.prompt,stimulus:q.stimulus??null,options:x.order.map((o,i)=>({displayedIndex:i,text:x.removed.includes(o)?null:q.options[o],removed:x.removed.includes(o)}))},selectedDisplayedIndex:s.selected===null?null:x.order.indexOf(s.selected),aids:{...aid(s),canTwoOptions:isPending(s)&&!!aid(s).twoOptions&&!x.assisted&&!x.swapped,canSwap:!!availableSwap(s)}};
  }
  function review(h){const s=session(h);return s.slots.flatMap((x,i)=>visible(s,x,i)?[entryReview(s,x,i)]:[]);}
  function serialize(h){return JSON.stringify(session(h));}

  function validateSnapshot(s){
    assert(s&&s.version===1&&s.engineVersion===ENGINE_VERSION&&s.bankHash===hash&&s.provisionalPilot===true&&/^EPT-[a-f0-9]{32}$/.test(s.id),"Ασυμβίβαστη αποθηκευμένη συνεδρία.");
    const cfg=settingsFor(bank,r,s.settings);assert(equal(cfg,s.settings),"Μη κανονικές ρυθμίσεις.");
    const p=s.accepted,mode=cfg.mode;
    assert(p&&["strict","shorter","mixed"].includes(p.kind)&&integer(p.length,1,cfg.length)&&(p.kind==="strict"?p.length===cfg.length&&p.confirmed===false:p.confirmed===true)&&(p.kind!=="shorter"||p.length<cfg.length),"Μη έγκυρη αποδοχή σύνθεσης.");
    assert(mode==="practice"?p.kind!=="mixed":modeLengths(r,mode).includes(p.length),"Μη έγκυρη αποθηκευμένη σύνθεση.");
    const n=p.length*cfg.teams,base=slotsFor(r,mode,p.length,cfg.teams,isFull(cfg)),pool=new Set(poolFor(qs,r,cfg).map(q=>q.id));
    assert(Array.isArray(s.slots)&&s.slots.length===n&&integer(s.cursor,0,n-1)&&["awaiting_start","presenting","locked","feedback","complete"].includes(s.phase)&&integer(s.seed,0,0xffffffff)&&integer(s.started)&&integer(s.lastNow,s.started),"Μη έγκυρη κατάσταση συνεδρίας.");
    const groups=new Set(),assisted=Array(cfg.teams).fill(0),swapped=[];let lastResultAt=s.started;
    for(const [i,x] of s.slots.entries()){
      const q=byId.get(x.id),expected=base[i];
      assert(q&&pool.has(q.id)&&x.group===groupKey(q)&&!groups.has(x.group)&&x.slot&&matches(q,x.slot)&&equal(Object.keys(x.slot).sort(),Object.keys(expected).sort()),"Μη έγκυρη θέση ή ομάδα αποκλεισμού.");
      groups.add(x.group);
      if(p.kind!=="mixed")assert(equal(x.slot,expected),"Αλλαγμένο πρότυπο θέσεων.");
      else {assert(DIFF.includes(x.slot.difficulty)&&x.slot.team===expected.team&&x.slot.round===expected.round&&x.slot.teaching_mode===expected.teaching_mode,"Μη ισότιμη μεικτή σύνθεση.");if(mode==="classroom"&&x.slot.team>0)assert(s.slots[i-x.slot.team].slot.difficulty===x.slot.difficulty,"Ανισότιμος γύρος.");}
      assert(Array.isArray(x.order)&&equal([...x.order].sort(),[0,1,2,3])&&Array.isArray(x.removed)&&typeof x.assisted==="boolean"&&typeof x.swapped==="boolean"&&!(x.assisted&&x.swapped),"Μη έγκυρη διάταξη επιλογών.");
      assert(equal(x.order,perm(s.seed,i,x.swapped?4321:0)),"Αλλαγμένη σειρά επιλογών.");
      assert(x.assisted?(x.removed.length===2&&new Set(x.removed).size===2&&x.removed.every(v=>integer(v,0,3)&&v!==q.correct_index)):x.removed.length===0,"Μη έγκυρο βοήθημα.");
      if(x.assisted){assert(mode!=="practice","Βοήθημα σε Μελέτη.");assert(equal(x.removed,shuffled([0,1,2,3].filter(v=>v!==q.correct_index),seededRandom((s.seed+i*31+573)>>>0)).slice(0,2)),"Αλλαγμένη απόκρυψη επιλογών.");assisted[x.slot.team??0]++;}
      if(x.swapped){assert(mode==="challenge","Αλλαγή εκτός Αγώνα.");swapped.push(i);}
      const expectedResult=i<s.cursor||s.phase==="complete"||(i===s.cursor&&["locked","feedback"].includes(s.phase));
      assert(expectedResult?!!x.result:x.result===null,"Μη έγκυρη ακολουθία απαντήσεων.");
      if(i>s.cursor)assert(!x.assisted&&!x.swapped,"Βοήθημα σε μελλοντική θέση.");
      if(x.result){const a=x.result;assert(["correct","wrong","pass","timeout"].includes(a.outcome)&&integer(a.at,lastResultAt,s.lastNow)&&a.points===resultPoints(r,mode,q.difficulty,a.outcome,x.assisted),"Μη έγκυρο αποτέλεσμα.");lastResultAt=a.at;
        if(["correct","wrong"].includes(a.outcome))assert(integer(a.selected,0,3)&&!x.removed.includes(a.selected)&&(a.selected===q.correct_index)===(a.outcome==="correct"),"Μη έγκυρη απάντηση.");
        else assert(a.selected===null&&(a.outcome!=="timeout"||cfg.timerSeconds>0),"Μη έγκυρη παράλειψη ή λήξη.");}
    }
    assert(swapped.length<=1&&Array.isArray(s.retired)&&s.retired.length===swapped.length,"Μη έγκυρες αντικαταστάσεις.");
    for(const v of s.retired){const q=byId.get(v.id);assert(q&&pool.has(v.id)&&v.group===groupKey(q)&&!groups.has(v.group)&&swapped.includes(v.index)&&matches(q,s.slots[v.index].slot),"Μη έγκυρη αποσυρθείσα ερώτηση.");groups.add(v.group);}
    assert(Array.isArray(s.aids)&&s.aids.length===cfg.teams,"Μη έγκυρες ομάδες.");
    for(let i=0;i<cfg.teams;i++){const a=makeAid(mode);assert(assisted[i]<=a.twoOptions&&equal(s.aids[i],{twoOptions:a.twoOptions-assisted[i],swap:a.swap-(i===0?swapped.length:0)}),"Μη έγκυρα υπόλοιπα βοηθημάτων.");}
    assert(s.phase!=="locked"||mode==="classroom","Μη έγκυρη αποκάλυψη.");
    assert(s.phase!=="awaiting_start"||(mode==="classroom"&&cfg.timerSeconds>0&&!current(s).assisted),"Μη έγκυρη έναρξη γύρου.");
    if(s.phase==="presenting"&&cfg.timerSeconds)assert(integer(s.deadline,s.lastNow+1)&&s.deadline-s.lastNow<=cfg.timerSeconds*1000,"Μη έγκυρη λήξη χρόνου.");
    else assert(s.deadline===null,"Μη έγκυρο χρονόμετρο.");
    assert(s.selected===null||(s.phase==="presenting"&&integer(s.selected,0,3)&&!current(s).removed.includes(s.selected)),"Μη έγκυρη επιλογή.");
    assert(s.phase==="complete"?s.cursor===n-1&&integer(s.ended,s.started,s.lastNow):s.ended===null,"Μη έγκυρη ολοκλήρωση.");
    return s;
  }
  function restore(json,now=Date.now()){
    const s=validateSnapshot(JSON.parse(json));tickState(s,now);return toHandle(s);
  }
  const emptyProgress=()=>({version:1,bankHash:hash,modes:Object.fromEntries(MODES.map(m=>[m,{recent:[],byQuestion:{},applied:[]}]))});
  function validateProgress(p){
    assert(p?.version===1&&p.bankHash===hash&&p.modes&&Object.keys(p.modes).length===3,"Ασυμβίβαστη πρόοδος.");
    for(const mode of MODES){const v=p.modes[mode];assert(v&&Array.isArray(v.recent)&&v.recent.length<=r.selection.recent_sessions_soft&&Array.isArray(v.applied)&&v.applied.every(id=>typeof id==="string"&&/^EPT-[a-f0-9]{32}$/.test(id))&&new Set(v.applied).size===v.applied.length&&v.byQuestion&&typeof v.byQuestion==="object"&&!Array.isArray(v.byQuestion),"Μη έγκυρο ιστορικό.");
      for(const row of v.recent)assert(Array.isArray(row)&&row.every(id=>byId.has(id))&&new Set(row).size===row.length,"Μη έγκυρο πρόσφατο ιστορικό.");
      for(const [id,x] of Object.entries(v.byQuestion))assert(byId.has(id)&&integer(x.attempts,1)&&["correct","wrong","pass","timeout"].every(k=>integer(x[k]))&&x.attempts===x.correct+x.wrong+x.pass+x.timeout&&integer(x.assisted,0,x.attempts)&&["correct","wrong","pass","timeout"].includes(x.lastOutcome),"Μη έγκυρη πρόοδος ερώτησης.");
    }
    return p;
  }
  function historyFrom(progress,mode){
    assert(MODES.includes(mode),"Άγνωστος τρόπος.");const v=validateProgress(progress).modes[mode];
    return {recent:copy(v.recent),missed:Object.entries(v.byQuestion).filter(([,x])=>x.lastOutcome==="wrong"||x.lastOutcome==="pass"||x.lastOutcome==="timeout").map(([id])=>id)};
  }
  function recordProgress(h,progress=emptyProgress()){
    const s=session(h);assert(s.phase==="complete","Η πρόοδος καταγράφεται μετά την ολοκλήρωση.");const p=copy(validateProgress(progress)),v=p.modes[s.settings.mode];
    if(v.applied.includes(s.id))return p;
    for(const x of s.slots){const n=v.byQuestion[x.id]??={attempts:0,correct:0,wrong:0,pass:0,timeout:0,assisted:0,lastOutcome:null};n.attempts++;n[x.result.outcome]++;if(x.assisted)n.assisted++;n.lastOutcome=x.result.outcome;}
    v.applied.push(s.id);v.recent.unshift(s.slots.map(x=>x.id));v.recent=v.recent.slice(0,r.selection.recent_sessions_soft);return p;
  }
  function exportCSV(h){
    const s=session(h);assert(s.phase==="complete","Η εξαγωγή επιτρέπεται μετά την ολοκλήρωση.");
    const cell=v=>'"'+String(v??"").replace(/"/g,'""')+'"';
    const header=["mode","team","question_id","unit_id","category","difficulty","outcome","two_options","swap","points"];
    const rows=s.slots.map(x=>{const q=byId.get(x.id);return [s.settings.mode,x.slot.team===undefined?"":teamLabels[x.slot.team],q.id,q.unit_id,q.primary_category,q.difficulty,x.result.outcome,x.assisted,x.swapped,x.result.points];});
    return [header,...rows].map(row=>row.map(cell).join(",")).join("\r\n")+"\r\n";
  }
  return Object.freeze({version:ENGINE_VERSION,bankHash:hash,metadata:freeze({count:qs.length,units:copy(bank.unit_map),categories:[...CATEGORIES],coreCount:r.bank.default_eligible_count,bankStatus:bank.status}),prepare,start,startQuestion,select,commit,pass,reveal,advance,twoOptions,swap,tick:(h,now=Date.now())=>tickState(session(h),now),view,summarize,standings,review,serialize,restore,emptyProgress,validateProgress,recordProgress,historyFrom,exportCSV});
}
