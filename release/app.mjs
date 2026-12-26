import {createEngine,DIFF,CATEGORIES,MODES} from "../src/engine.mjs";
import {createPersistence,RELEASE_NAMESPACE} from "../src/persistence.mjs";
import {keyboardAction} from "../src/keyboard.mjs";

const $=id=>document.getElementById(id);
const main=$("main"), announce=$("announce");
const MODE={practice:["Μελέτη","Εξάσκηση με άμεση ανατροφοδότηση, χωρίς βαθμούς.","Μ"],challenge:["Αγώνας γνώσεων","Διαβαθμισμένες ερωτήσεις, βαθμολογία και βοηθήματα.","Α"],classroom:["Συνεργατική τάξη","Ισότιμοι γύροι για 2–4 ομάδες στην ίδια συσκευή.","Π"]};
const DIFFICULTY={easy:"Εύκολη",medium:"Μέτρια",hard:"Δύσκολη"};
const CATEGORY={INTRO:"Εισαγωγή",CONTENT:"Περιεχόμενο",INTERPRETATION:"Ερμηνεία",LEXIS:"Λεξιλόγιο",GRAMMAR:"Γραμματική",SYNTAX:"Σύνταξη",RHETORIC:"Ρητορική",CRITICAL:"Κριτική σκέψη",SYNTHESIS:"Σύνθεση"};
const TEACHING={INTRO:"Εισαγωγή",P:"Πρωτότυπο και μετάφραση",TA:"Από μετάφραση",GENERAL:"Συνθετικές ερωτήσεις",CONTEXT:"Προαιρετικό ιστορικό πλαίσιο"};
const OUTCOME={correct:"Σωστή απάντηση",wrong:"Λανθασμένη απάντηση",pass:"Παράλειψη",timeout:"Έληξε ο χρόνος"};
const LETTER=["Α","Β","Γ","Δ"];
const BANK_REVISION="1.0.1-rc.2";
const REPORT_REASONS={unclear:"Ασαφής διατύπωση",multiple:"Περισσότερες πιθανές απαντήσεις",key:"Αμφισβήτηση κλειδιού ή αιτιολόγησης",source:"Παραπομπή ή τεκμηρίωση",difficulty:"Διαβάθμιση δυσκολίας",readability:"Τεχνικό ζήτημα ή αναγνωσιμότητα"};
const reports=new Map();
const esc=s=>String(s??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const pct=v=>v===null?"—":v.toLocaleString("el-GR",{maximumFractionDigits:1})+"%";
const num=v=>v.toLocaleString("el-GR");
const checked=v=>v?" checked":"";
const disabled=v=>v?" disabled":"";
const btn=(action,label,cls="",attrs="")=>`<button type="button" class="btn ${cls}" data-action="${action}" ${attrs}>${esc(label)}</button>`;
const note=(s,cls="")=>`<div class="notice ${cls}">${esc(s)}</div>`;
const heading=(id,text)=>`<h2 id="${id}" tabindex="-1">${esc(text)}</h2>`;
let engine,rules,persistence,handle=null,offer=null,screen="loading",timerTask=null,renderedPhase=null,renderedPosition=0,endedId=null;
let storageLocked=false,storageChoice=false,classStorage=false,pilot=false,mode="practice",config=null,showOnlyMissed=false;
const storageLabel=(forMode=mode)=>{if(!persistence)return "Μνήμη συνεδρίας (προεπιλογή)";const s=persistence.status();if(!s.localAvailable)return "Μνήμη συνεδρίας (χάνεται στο κλείσιμο)";if(forMode==="all")return s.classroomPersistent?"Ατομική και ομαδική πρόοδος στη συσκευή":"Ατομική πρόοδος στη συσκευή· ομαδική μόνο στη μνήμη";if(forMode==="classroom"&&!s.classroomPersistent)return "Ομαδική πρόοδος μόνο στη μνήμη (χάνεται στο κλείσιμο)";return "Πρόοδος στον συγκεκριμένο φυλλομετρητή";};
const units=()=>engine.metadata.units;
const unitLabel=id=>{const u=units().find(u=>u.id===id);return u?(id.startsWith("K")?id.slice(1)+" · ":"")+u.name:id};
function focus(id="screen-title"){requestAnimationFrame(()=>$(id)?.focus({preventScroll:true}));}
function speak(s){announce.textContent=s;}
function viewPage(html,name,focusId="screen-title"){clearInterval(timerTask);timerTask=null;const initial=screen==="loading",changed=screen!==name;screen=name;main.innerHTML=html;if(changed)window.scrollTo(0,0);if(!initial||name==="error")focus(focusId);}
function error(message){let e=$("error");if(!e){e=document.createElement("div");e.id="error";e.className="notice error";e.setAttribute("role","alert");main.prepend(e);}e.textContent=message;e.setAttribute("tabindex","-1");e.focus({preventScroll:true});}
function notifyStatus(){const list=persistence?.status().notices??[];return list.map(s=>note(s)).join("");}
function setMode(m){mode=m;const cfg=rules.mode[m];config={...config,mode:m,length:m==="classroom"?cfg.default_questions_per_team:cfg.default_length,teams:m==="classroom"?cfg.default_teams:1,timerSeconds:0};}
function field(key,label,values,selected){
  return `<div class="field"><label for="${key}">${label}</label><select id="${key}">${values.map(([v,t])=>`<option value="${v}"${v===selected?" selected":""}>${esc(t)}</option>`).join("")}</select></div>`;
}
function filter(key,label,items){
  const values=config.filters[key]??[];
  return `<details class="filter"${values.length?" open":""}><summary>${label} <span class="small" id="count-${key}">(${values.length?values.length+" επιλογές":"όλες"})</span></summary><div class="filter-grid">${items.map(([v,t])=>`<label class="check"><input type="checkbox" name="${key}" value="${esc(v)}"${checked(values.includes(v))}${disabled((v==="K34"||v==="CONTEXT")&&!config.includeContext)}><span>${esc(t)}</span></label>`).join("")}</div></details>`;
}
function readSetup(){
  if(screen!=="setup")return;
  config.length=Number($("length").value);config.teams=mode==="classroom"?Number($("teams").value):1;config.timerSeconds=mode==="practice"?0:Number($("timerSeconds").value);
  config.includeContext=$("context").checked;pilot=$("pilot").checked;
  for(const key of ["unit_id","primary_category","teaching_mode","difficulty"])config.filters[key]=[...main.querySelectorAll(`input[name="${key}"]:checked:not(:disabled)`)].map(i=>i.value);
  if(!storageLocked){storageChoice=$("storage").checked;classStorage=storageChoice&&$("classStorage").checked;}
}
function ensurePersistence(){
  if(!persistence){persistence=createPersistence(engine,{optIn:storageChoice,classroomOptIn:classStorage,namespace:RELEASE_NAMESPACE});storageLocked=true;}
  return persistence;
}
function setup(preserve=false){
  if(preserve)readSetup();
  offer=null;
  const cfg=rules.mode[mode],lengths=mode==="classroom"?cfg.questions_per_team_options:cfg.length_options;
  viewPage(`<section class="hero"><div class="hero-copy"><p class="eyebrow">Αρχαία Ελληνικά · Β΄ Λυκείου</p><h1 id="screen-title" tabindex="-1">Περικλέους Επιτάφιος</h1><p>Διερεύνησε τον λόγο του Περικλή, τις αξίες της πόλης και το νόημα της πολιτειότητας, μέσα από ερωτήσεις με τεκμηριωμένη ανατροφοδότηση.</p></div></section>
  <div class="section-title"><h2>Επίλεξε τρόπο παιχνιδιού</h2><span>500 ερωτήσεις · 486 στη βασική ύλη</span></div>
  <div class="mode-grid" role="group" aria-label="Τρόποι παιχνιδιού">${MODES.map(m=>`<button type="button" class="mode-card" data-action="mode" data-mode="${m}" aria-pressed="${m===mode}"><span class="mode-icon" aria-hidden="true">${MODE[m][2]}</span><strong>${MODE[m][0]}</strong><span>${MODE[m][1]}</span></button>`).join("")}</div>
  <div class="setup-grid"><section class="panel" aria-labelledby="setup-title"><h2 id="setup-title">Σύνθεση παρτίδας</h2><p class="small">Χωρίς επιλογή φίλτρων, χρησιμοποιείται ολόκληρη η βασική ύλη. Τα φίλτρα διαφορετικών πεδίων συνδυάζονται μεταξύ τους.</p>
  <div class="field-grid">${field("length",mode==="classroom"?"Ερωτήσεις ανά ομάδα":"Ερωτήσεις",lengths.map(n=>[n,n]),config.length)}
  ${mode==="classroom"?field("teams","Ομάδες",cfg.team_count_options.map(n=>[n,n]),config.teams):""}
  ${mode!=="practice"?field("timerSeconds","Χρόνος ανά ερώτηση",cfg.timer_options_seconds.map(n=>[n,n?n+" δευτ.":"Χωρίς χρονόμετρο"]),config.timerSeconds):""}</div>
  <label class="check"><input id="context" type="checkbox"${checked(config.includeContext)}><span>Συμπερίληψη του κεφ. 34 ως προαιρετικού ιστορικού πλαισίου (14 ερωτήσεις).</span></label>
  ${filter("unit_id","Ενότητες",units().map(u=>[u.id,unitLabel(u.id)+" ("+u.question_count+")"]))}
  ${filter("primary_category","Γνωστικές κατηγορίες",CATEGORIES.map(c=>[c,CATEGORY[c]]))}
  ${filter("teaching_mode","Τρόπος διδασκαλίας",Object.entries(TEACHING))}
  ${filter("difficulty","Δυσκολία",DIFF.map(d=>[d,DIFFICULTY[d]]))}
  <div class="actions">${btn("resetFilters","Επαναφορά φίλτρων","quiet")}</div>
  </section><aside class="panel"><h2>Πριν από την έναρξη</h2>
  ${note("v1.0.1-rc.4: διαμορφωτική εκπαιδευτική χρήση. Εκκρεμούν ανεξάρτητος διδακτικός έλεγχος και εμπειρική αξιολόγηση. Δεν χρησιμοποιείται για επίσημη βαθμολόγηση.")}
  <label class="check"><input type="checkbox" id="pilot"${checked(pilot)}><span>Επιβεβαιώνω την έγκριση του εκπαιδευτικού για διαμορφωτική χρήση.</span></label>
  <h3 style="margin-top:16px">Ιδιωτικότητα</h3><p class="small">Δεν απαιτούνται λογαριασμοί ή ονόματα. Χωρίς συναίνεση, η πρόοδος μένει μόνο στη μνήμη. Ο χρόνος συνεχίζει να μετρά εάν φύγεις από την παρτίδα.</p>
  <label class="check"><input id="storage" type="checkbox"${checked(storageChoice)}${disabled(storageLocked)}><span>Προαιρετική αποθήκευση στη συσκευή.</span></label>
  <label class="check"><input id="classStorage" type="checkbox"${checked(classStorage)}${disabled(storageLocked||!storageChoice)}><span>Επιπλέον αποθήκευση της ομαδικής προόδου.</span></label>
  ${storageLocked?`<p class="small">${esc(storageLabel())}. Για αλλαγή επιλογής, επαναφόρτωσε τη σελίδα.</p>`:""}
  ${notifyStatus()}<div id="error" role="alert"></div>
  <div class="actions">${btn("prepare","Έλεγχος και έναρξη","wide",'id="prepare"'+disabled(!pilot))}${btn("resume","Συνέχεια προηγούμενης παρτίδας","secondary wide",'id="resume"'+disabled(!pilot))}</div>
  <p class="small" style="margin-top:12px">Πληκτρολόγιο: στην εκφώνηση ή στις ενεργές επιλογές, 1–4 επιλογή· στην εκφώνηση ή στην επιλεγμένη απάντηση, Enter υποβολή ή συνέχεια. Esc επιστροφή από το κύριο περιεχόμενο.</p></aside></div>`,"setup");
}
function prepare(){
  readSetup();if(!pilot)return error("Απαιτείται έγκριση του εκπαιδευτικού για διαμορφωτική χρήση.");
  const p=ensurePersistence();offer=engine.prepare(config,engine.historyFrom(p.loadProgress(),mode));
  const options=offer.options.map((o,i)=>`<article class="plan"><h3>${o.kind==="strict"?"Ζητούμενη σύνθεση":o.kind==="shorter"?"Μικρότερη σύνθεση":"Μεικτή δυσκολία"}</h3>
  <p>${o.total} ερωτήσεις${mode==="classroom"?" · "+o.length+" ανά ομάδα":""} · ${mode!=="practice"?o.maxPoints+" μέγιστοι βαθμοί"+(mode==="classroom"?" ανά ομάδα":""):"χωρίς βαθμούς"}</p>
  <p class="small">${DIFF.map(d=>DIFFICULTY[d]+": "+o.difficultyCounts[d]).join(" · ")}${mode==="classroom"?" (ανά ομάδα)":""}</p>
  ${o.requiresConfirmation?`<label class="check"><input id="accept-${i}" type="checkbox" data-plan="${i}"><span>Αποδέχομαι ρητά την εναλλακτική σύνθεση.</span></label>`:""}
  ${btn("start",o.kind==="strict"?"Έναρξη παρτίδας":"Έναρξη με αυτή τη σύνθεση","",`data-plan="${i}" id="start-${i}"`+disabled(o.requiresConfirmation))}</article>`).join("");
  viewPage(`<div class="panel" style="max-width:760px;margin:auto">${heading("screen-title","Έλεγχος σύνθεσης")}<p>${esc(MODE[mode][0])} · ${offer.poolCount} διαθέσιμες ερωτήσεις στα επιλεγμένα φίλτρα · ${offer.capacity} διακριτές ομάδες ερωτήσεων.</p>${offer.warning?note(offer.warning,"error"):note("Η ζητούμενη σύνθεση είναι εφικτή.","success")}${options}${notifyStatus()}<div id="error" role="alert"></div><div class="actions">${btn("setup","Επιστροφή στις ρυθμίσεις","secondary")}</div></div>`,"plan");
}
function start(i){
  const chosen=offer?.options[i];if(!chosen)return;
  const acceptAlternative=chosen.requiresConfirmation&&!!$("accept-"+i)?.checked;
  if(chosen.requiresConfirmation&&!acceptAlternative)return;
  const previous=persistence.loadActive(mode);
  if(previous&&!window.confirm("Υπάρχει προηγούμενη παρτίδα σε αυτόν τον τρόπο. Να αντικατασταθεί;"))return;
  handle=engine.start(offer,chosen.id,{acceptAlternative,pilotApproved:pilot});endedId=null;showOnlyMissed=false;
  persistence.saveActive(handle);showGame();
}
function resume(){
  readSetup();if(!pilot)return error("Απαιτείται έγκριση του εκπαιδευτικού για διαμορφωτική χρήση.");
  const h=ensurePersistence().loadActive(mode);if(!h){setup();return error("Δεν βρέθηκε ενεργή παρτίδα για τον επιλεγμένο τρόπο.");}
  handle=h;endedId=null;showOnlyMissed=false;showGame();
}
function optionList(q,feedback=false,locked=false,selected=null){
  return `<div class="options" role="group" aria-label="Επιλογές απάντησης">${q.options.map(o=>{
    const i=o.displayedIndex,correct=feedback&&i===q.correctDisplayedIndex,wrong=feedback&&i===q.selectedDisplayedIndex&&!correct;
    const label=correct?"Σωστή επιλογή"+(i===q.selectedDisplayedIndex?" · Η απάντησή σου":""):wrong?"Η απάντησή σου":o.removed?"Αφαιρέθηκε με βοήθημα":"";
    return `<button type="button" id="opt-${i}" class="option${o.removed?" removed":""}${correct?" correct":""}${wrong?" wrong":""}" data-action="select" data-index="${i}" aria-pressed="${(feedback?q.selectedDisplayedIndex:selected)===i}"${!feedback&&!locked&&!o.removed?' aria-keyshortcuts="'+(i+1)+'"':""}${disabled(feedback||locked||o.removed)}><span class="option-key">${LETTER[i]}</span><span class="option-body">${esc(o.text??"Αφαιρέθηκε")}${label?`<span class="answer-label">${esc(label)}</span>`:""}</span></button>`;
  }).join("")}</div>`;
}
function reportForm(f){
  return '<details class="report-box"><summary>Αναφορά προς εκπαιδευτικό · '+esc(f.id)+'</summary><div class="report-fields"><label class="field"><span>Λόγος αναφοράς</span><select data-report-reason aria-label="Λόγος αναφοράς '+esc(f.id)+'">'+Object.entries(REPORT_REASONS).map(([k,v])=>'<option value="'+k+'">'+esc(v)+'</option>').join("")+'</select></label>'+btn("flag","Καταχώριση αναφοράς","secondary",'data-question="'+esc(f.id)+'"')+'<p data-report-status class="small" role="status">Οι αναφορές μένουν στη μνήμη μέχρι την εξαγωγή.</p></div></details>';
}
function flag(el){
  const id=el.dataset.question,box=el.closest(".report-box"),reason=box?.querySelector("[data-report-reason]")?.value;
  if(!handle||!engine.review(handle).some(q=>q.id===id)||!Object.hasOwn(REPORT_REASONS,reason))return;
  const key=id+":"+reason,existing=reports.has(key);
  if(!existing)reports.set(key,{id,reason,mode:engine.view(handle).mode});
  const message=existing?"Η ίδια αναφορά έχει ήδη καταχωριστεί.":"Η αναφορά καταχωρίστηκε.";
  box.querySelector("[data-report-status]").textContent=message;speak(message);
}
function showReports(){
  if(screen==="setup")readSetup();
  const rows=[...reports.entries()];
  const items=rows.map(([k,r])=>'<tr><th scope="row">'+esc(r.id)+'</th><td>'+esc(REPORT_REASONS[r.reason])+'</td><td>'+esc(MODE[r.mode][0])+'</td><td>'+btn("removeReport","Αφαίρεση","quiet",'data-key="'+esc(k)+'" aria-label="Αφαίρεση αναφοράς '+esc(r.id)+'"')+'</td></tr>').join("");
  const table=rows.length?'<div class="table-scroll report-table"><table class="breakdown"><caption>'+rows.length+' μοναδικές αναφορές</caption><thead><tr><th scope="col">Κωδικός</th><th scope="col">Λόγος</th><th scope="col">Τρόπος</th><th scope="col">Ενέργεια</th></tr></thead><tbody>'+items+'</tbody></table></div>':note("Δεν υπάρχουν αναφορές. Η καταχώριση γίνεται αφού εμφανιστεί η ανατροφοδότηση μιας ερώτησης.");
  viewPage('<section class="panel"><h1 id="screen-title" tabindex="-1">Αναφορές ερωτήσεων</h1><p style="margin-top:12px">Σημείωσε ζητήματα διατύπωσης, κλειδιού, τεκμηρίωσης, δυσκολίας ή αναγνωσιμότητας. Οι αναφορές δεν αλλάζουν τη βαθμολογία, δεν αποστέλλονται αυτόματα και δεν αποθηκεύονται μόνιμα.</p><div class="actions">'+btn("reportCSV","Εξαγωγή ανώνυμων αναφορών CSV","",disabled(!rows.length))+btn("clearReports","Διαγραφή αναφορών","danger",disabled(!rows.length))+btn("setup","Αρχική","secondary")+(handle?btn("returnGame","Επιστροφή στην παρτίδα","secondary"):"")+'</div>'+table+'<p class="small">Εξαγωγή πριν από το κλείσιμο του φυλλομετρητή. Περιλαμβάνονται μόνο αναθεώρηση, κωδικός ερώτησης, κατηγορία και τρόπος παιχνιδιού.</p></section>',"reports");
}
function saveCSV(name,text){
  const url=URL.createObjectURL(new Blob(["\uFEFF"+text],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function reportCSV(){
  if(!reports.size)return;
  const cell=v=>'"'+String(v??"").replaceAll('"','""')+'"';
  const lines=[["bank_revision","question_id","reason","mode"],...[...reports.values()].map(r=>[BANK_REVISION,r.id,r.reason,r.mode])];
  saveCSV("Epitaphios_2.0_v1.0.1-rc.4_question_reports.csv",lines.map(r=>r.map(cell).join(",")).join("\r\n")+"\r\n");
}
function help(){
  if(screen==="setup")readSetup();
  viewPage('<section class="panel"><h1 id="screen-title" tabindex="-1">Οδηγίες χρήσης</h1><div class="help-grid"><article><h2>Για τον εκπαιδευτικό</h2><ol><li>Επίλεξε τρόπο, έκταση και φίλτρα της διδαγμένης ύλης.</li><li>Επιβεβαίωσε την έγκριση για διαμορφωτική χρήση. Έλεγξε τη σύνθεση πριν από την έναρξη.</li><li>Στη συνεργατική τάξη συντόνισε τις ομάδες στην ίδια συσκευή. Με χρονόμετρο εκκίνησε την ερώτηση όταν είναι έτοιμες.</li><li>Μετά από κάθε απάντηση, αποκάλυψε την αιτιολόγηση και τη σχετική παραπομπή.</li><li>Στο τέλος, ανασκόπησε τα λάθη και εξήγαγε ανώνυμα αποτελέσματα ή αναφορές για βελτίωση.</li></ol></article><article><h2>Για τον μαθητή</h2><ul><li>Διάβασε το ερώτημα και το αρχαίο χωρίο, όταν υπάρχει.</li><li>Επίλεξε μία απάντηση και υπέβαλέ την. Με την εστίαση στην εκφώνηση ή στις απαντήσεις, τα πλήκτρα 1–4 επιλέγουν απάντηση. Enter στην εκφώνηση ή στην επιλεγμένη απάντηση υποβάλλει ή συνεχίζει. Τα Tab και Shift+Tab μετακινούν την εστίαση στα στοιχεία χειρισμού.</li><li>Στη Μελέτη μαθαίνεις χωρίς βαθμούς και χρονόμετρο. Στον Αγώνα η βοήθεια δύο επιλογών αποδίδει 60% της αξίας μιας σωστής απάντησης.</li><li>Μετά την αποκάλυψη, διάβασε την αιτιολόγηση και έλεγξε το κείμενο. Αν εντοπίσεις πρόβλημα, χρησιμοποίησε την αναφορά.</li></ul></article></div><div class="notice">Η έκδοση 1.0.1-rc.4 είναι διαμορφωτικό εργαλείο. Εκκρεμεί ανεξάρτητος διδακτικός έλεγχος. Δεν αξιολογεί επίσημα μαθητές και δεν υποκαθιστά το σχολικό κείμενο. Η δυσκολία δεν έχει ακόμη βαθμονομηθεί εμπειρικά.</div><div class="actions">'+btn("setup","Αρχική")+(handle?btn("returnGame","Επιστροφή στην παρτίδα","secondary"):"")+'</div></section>',"help");
}
function openAux(fn){if(!engine)return;if(screen==="game"){if(!window.confirm("Μετάβαση σε άλλη οθόνη; Το χρονόμετρο, αν υπάρχει, συνεχίζει."))return;engine.view(handle);persistence.saveActive(handle);}fn();}

function feedbackBox(f){
  return `<section class="feedback ${f.outcome==="correct"?"correct":"incorrect"}" aria-label="Ανατροφοδότηση"><h3>${esc(OUTCOME[f.outcome])}</h3><p><strong>Σωστή επιλογή:</strong> ${esc(f.correctAnswer)}</p><p>${esc(f.explanation)}</p><p class="citation">${esc(f.chapterReference??"")} ${esc(f.citation)} · ${esc(DIFFICULTY[f.difficulty])} · ${esc(CATEGORY[f.category])}</p>${f.assisted?'<p class="small">Χρησιμοποιήθηκε βοήθημα δύο επιλογών (60% της αξίας εάν σωστή).</p>':""}${f.swapped?'<p class="small">Η ερώτηση αντικατέστησε την αρχική.</p>':""}${reportForm(f)}</section>`;
}
function teamStrip(v){
  return !v.standings.length?"":`<div class="team-strip" aria-label="Ομάδες">${v.standings.map(t=>`<div class="team${v.phase!=="complete"&&v.team===t.team?" current":""}"><span>Ομάδα ${esc(t.label)}${v.phase!=="complete"&&v.team===t.team?" · σειρά της":""}${t.rank!==null?" · Θέση "+t.rank:""}</span><strong>${num(t.points)} βαθμοί</strong><span>${t.done}/${t.total} απαντήσεις · ${pct(t.accuracy)} ακρίβεια</span></div>`).join("")}</div>`;
}
function stat(label,value){return `<div class="stat"><strong>${esc(value)}</strong><span>${esc(label)}</span></div>`;}
function showGame(focusId="screen-title",message=""){
  const v=engine.view(handle);renderedPhase=v.phase;renderedPosition=v.position;
  if(v.phase==="complete"){if(endedId!==v.id){persistence.finish(handle);endedId=v.id;}return results(v);}
  let q=v.question??v.feedback,content;
  if(v.phase==="awaiting_start"){
    content=`<h2 class="question-title" id="screen-title" tabindex="-1">Ομάδα ${esc(v.teamLabel)}, ετοιμαστείτε!</h2><p>Ο εκπαιδευτικός ξεκινά την ερώτηση. Ο διαθέσιμος χρόνος είναι ${v.timerSeconds} δευτερόλεπτα.</p><div class="actions">${btn("startQuestion","Εμφάνιση ερώτησης και έναρξη χρόνου","",'id="primary"')}</div>`;
  } else {
    const feedback=v.phase==="feedback",locked=v.phase==="locked";
    content=`<div class="question-meta"><span class="badge">${esc(DIFFICULTY[q.difficulty])}</span><span class="badge">${esc(CATEGORY[q.category])}</span><span class="unit">${esc(q.unitName)}</span></div>
      <h2 class="question-title" id="screen-title" tabindex="-1">${esc(q.prompt)}</h2>
      ${q.stimulus?`<blockquote class="stimulus" lang="grc">${esc(q.stimulus)}</blockquote>`:""}
      ${optionList(q,feedback,locked,v.selectedDisplayedIndex)}
      ${feedback?feedbackBox(v.feedback):locked?note("Η απάντηση κλειδώθηκε. Ο εκπαιδευτικός επιλέγει πότε θα αποκαλυφθεί η ανατροφοδότηση."):""}
      <div class="actions">${feedback?btn("advance",v.position===v.total?"Εμφάνιση αποτελεσμάτων":"Επόμενη ερώτηση","",'id="primary"'):locked?btn("reveal","Αποκάλυψη από εκπαιδευτικό","",'id="primary"'):btn("commit","Υποβολή απάντησης","",'id="primary"'+disabled(v.selectedDisplayedIndex===null))+btn("pass","Παράλειψη","secondary")}</div>`;
  }
  viewPage(`<div class="game-head"><div><p>${esc(MODE[v.mode][0])}${v.round?" · Γύρος "+v.round:""}</p><h1>Ερώτηση ${v.position} από ${v.total}</h1></div><button type="button" class="btn quiet" data-action="leave">Επιστροφή</button></div>
  <div class="progress-track" role="progressbar" aria-label="Ολοκλήρωση παρτίδας" aria-valuemin="0" aria-valuemax="${v.total}" aria-valuenow="${v.summary.done}"><div class="progress-fill" style="width:${v.summary.done/v.total*100}%"></div></div>
  ${teamStrip(v)}<div class="game-grid"><section class="panel question-card">${content}<div id="error" role="alert"></div></section>
  <aside class="panel"><h2>Η παρτίδα</h2>${v.remainingSeconds!==null?`<div class="timer${v.remainingSeconds<=10?" low":""}" id="timer-box"><span>Χρόνος</span><strong id="remaining" role="timer">${v.remainingSeconds}″</strong></div>`:""}<div class="stats">
  ${v.mode!=="practice"?stat("Βαθμοί",num(v.summary.points)+" / "+num(v.summary.max)):""}${stat("Σωστές",v.summary.correct+" / "+v.summary.done)}${stat("Ακρίβεια",pct(v.summary.accuracy))}${stat("Ακρίβεια χωρίς βοήθημα",pct(v.summary.unassistedAccuracy))}</div>
  ${v.phase==="presenting"&&v.mode!=="practice"?`<h3 style="margin-top:20px">Βοηθήματα</h3><p class="small">Δύο επιλογές: 60% της αξίας. Δεν συνδυάζονται στην ίδια ερώτηση.</p><div class="actions">${btn("twoOptions","Δύο επιλογές · "+v.aids.twoOptions,"secondary wide",disabled(!v.aids.canTwoOptions))}${v.mode==="challenge"?btn("swap","Αλλαγή ερώτησης · "+v.aids.swap,"secondary wide",disabled(!v.aids.canSwap)):""}</div>`:""}
  ${notifyStatus()}<p class="small" style="margin-top:14px">${esc(storageLabel())}.</p></aside></div>`,"game",focusId);
  if(message)speak(message);else if(v.feedback)speak(OUTCOME[v.feedback.outcome]+". "+v.feedback.correctAnswer+". "+v.feedback.explanation);else if(v.phase==="locked")speak("Η απάντηση κλειδώθηκε.");else speak("Ερώτηση "+v.position+" από "+v.total+(v.teamLabel?", ομάδα "+v.teamLabel:""));
  if(v.remainingSeconds!==null)timerTask=setInterval(()=>{
    if(screen!=="game"||!handle)return;
    const current=engine.view(handle);
    if(current.phase!==renderedPhase||current.position!==renderedPosition){persistence.saveActive(handle);showGame();return;}
    if($("remaining")){$("remaining").textContent=current.remainingSeconds+"″";$("timer-box").classList.toggle("low",current.remainingSeconds<=10);}
  },200);
}
function command(action,index){
  if(screen!=="game"||!handle)return;
  let changed=false,focusId="screen-title",message="";
  if(action==="select"){changed=engine.select(handle,index);focusId="opt-"+index;message=changed?"Επιλέχθηκε η απάντηση "+LETTER[index]:"";}
  else if(action==="twoOptions"){changed=engine.twoOptions(handle);message=changed?"Αφαιρέθηκαν δύο λανθασμένες επιλογές.":"";}
  else if(action==="swap"){changed=engine.swap(handle);message=changed?"Εμφανίζεται νέα ερώτηση.":"";}
  else if(["commit","pass","reveal","advance","startQuestion"].includes(action))changed=engine[action](handle);
  const v=engine.view(handle);
  if(changed||v.phase!==renderedPhase){persistence.saveActive(handle);showGame(v.phase===renderedPhase?focusId:"screen-title",message);}
}
function tile(label,value){return `<div class="result-tile"><strong>${esc(value)}</strong><span>${esc(label)}</span></div>`;}
function table(data,labels,caption){
  if(!Object.keys(data).length)return "";
  return `<div class="table-scroll"><table class="breakdown"><caption>${esc(caption)}</caption><thead><tr><th scope="col">Πεδίο</th><th scope="col">Σωστές</th><th scope="col">Ακρίβεια</th></tr></thead><tbody>${Object.entries(data).map(([k,x])=>`<tr><th scope="row">${esc(labels(k))}</th><td>${x.correct}/${x.done}</td><td>${pct(x.done?100*x.correct/x.done:null)}</td></tr>`).join("")}</tbody></table></div>`;
}
function results(v=engine.view(handle),focusId="screen-title"){
  const s=v.summary, all=engine.review(handle), rows=all.filter(f=>!showOnlyMissed||f.outcome!=="correct");
  viewPage(`<section class="panel"><div class="question-meta"><span class="badge">${esc(MODE[v.mode][0])}</span></div><h1 id="screen-title" tabindex="-1">Ολοκλήρωση παρτίδας</h1><p class="muted" style="margin-top:9px">Η ανασκόπηση είναι ευκαιρία για επανάληψη, όχι επίσημη αξιολόγηση.</p><div class="result-grid">
  ${v.mode!=="practice"?tile("Βαθμοί",num(s.points)+" / "+num(s.max))+tile("Ποσοστό βαθμολογίας",pct(s.scorePercent)):""}${tile("Σωστές απαντήσεις",s.correct+" / "+s.total)}${tile("Ακρίβεια",pct(s.accuracy))}${tile("Χωρίς βοήθημα",pct(s.unassistedAccuracy))}${tile("Λάθη",s.wrong)}${tile("Παραλείψεις / λήξεις",s.pass+" / "+s.timeout)}</div>
  ${v.standings.length?"<h2>Τελική κατάταξη · κοινή θέση στις ισοβαθμίες</h2>"+teamStrip(v):""}
  <div class="actions">${btn("setup","Νέα παρτίδα")}${btn("csv","Εξαγωγή ανώνυμου CSV","secondary")}${btn("progress","Η πρόοδός μου","secondary")}</div>${notifyStatus()}</section>
  <div class="setup-grid result-section"><section class="panel"><h2>Ανασκόπηση απαντήσεων</h2><label class="check"><input type="checkbox" id="missedOnly"${checked(showOnlyMissed)}><span>Μόνο λανθασμένες, παραλείψεις και λήξεις</span></label>
  ${rows.length?rows.map(f=>`<details class="review-item"><summary>${f.position}. ${f.team===null?"":"Ομάδα "+LETTER[f.team]+" · "}${esc(OUTCOME[f.outcome])} — ${esc(f.prompt)}</summary>${f.stimulus?`<blockquote class="stimulus" lang="grc">${esc(f.stimulus)}</blockquote>`:""}<p class="small">Επιλογή: ${esc(f.selectedDisplayedIndex===null?"Καμία":f.options[f.selectedDisplayedIndex].text)}${v.mode!=="practice"?" · "+f.points+" βαθμοί":""}</p>${feedbackBox(f)}</details>`).join(""):"<p>Δεν υπάρχουν ερωτήσεις για αυτή την προβολή.</p>"}</section>
  <aside class="panel"><h2>Ανάλυση επίδοσης</h2>${table(s.breakdown.units,unitLabel,"Ανά ενότητα")}${table(s.breakdown.categories,k=>CATEGORY[k],"Ανά κατηγορία")}</aside></div>`,"results",focusId);
}
function progress(){
  if(screen==="setup")readSetup();
  if(!persistence&&storageChoice)ensurePersistence();
  const p=persistence?persistence.loadProgress():engine.emptyProgress();
  const cards=MODES.map(m=>{const d=p.modes[m],q=Object.values(d.byQuestion),sum=k=>q.reduce((n,x)=>n+x[k],0),n=sum("attempts");return `<article class="panel"><h2>${esc(MODE[m][0])}</h2><div class="stats">${stat("Ολοκληρωμένες παρτίδες",d.applied.length)}${stat("Διαφορετικές ερωτήσεις",q.length)}${stat("Σύνολο απαντήσεων",n)}${stat("Ακρίβεια",pct(n?sum("correct")/n*100:null))}${stat("Για επανάληψη",q.filter(x=>x.lastOutcome!=="correct").length)}</div></article>`;}).join("");
  viewPage(`<section class="panel"><h1 id="screen-title" tabindex="-1">Η πρόοδός μου</h1><p style="margin-top:10px">Η πρόοδος καταγράφεται μόνο μετά την ολοκλήρωση μιας παρτίδας. Τα στοιχεία διατηρούνται χωριστά για κάθε τρόπο παιχνιδιού.</p><p class="small">${esc(storageLabel("all"))}.</p><div class="actions">${btn("setup","Αρχική","secondary")}${handle?btn("returnGame","Επιστροφή στην παρτίδα","secondary"):""}${btn("clear","Διαγραφή δεδομένων παιχνιδιού","danger")}</div>${notifyStatus()}</section><div class="mode-grid" style="margin-top:20px">${cards}</div>`,"progress");
}
function leave(){
  if(screen==="game"){
    if(!window.confirm("Επιστροφή στην αρχική; Η παρτίδα διατηρείται στη μνήμη ή στη συσκευή εάν έχεις συναινέσει. Το χρονόμετρο, αν υπάρχει, συνεχίζει."))return;
    engine.view(handle);persistence.saveActive(handle);setup();
  }else if(screen!=="loading")setup(screen==="setup");
}
function download(){
  const csv="\uFEFF"+engine.exportCSV(handle);
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download="Epitaphios_2.0_v1.0.1-rc.4_results.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function act(action,el){
  if(action==="mode"){readSetup();setMode(el.dataset.mode);setup();requestAnimationFrame(()=>main.querySelector(`[data-mode="${mode}"]`)?.focus());}
  else if(action==="resetFilters"){readSetup();config.filters={};config.includeContext=false;setup();}
  else if(action==="prepare")prepare();
  else if(action==="start")start(Number(el.dataset.plan));
  else if(action==="resume")resume();
  else if(action==="setup")setup();
  else if(action==="leave")leave();
  else if(action==="csv")download();
  else if(action==="flag")flag(el);
  else if(action==="reportCSV")reportCSV();
  else if(action==="removeReport"){reports.delete(el.dataset.key);showReports();}
  else if(action==="clearReports"){if(window.confirm("Να διαγραφούν οι μη εξαγμένες αναφορές;")){reports.clear();showReports();}}
  else if(action==="progress")progress();
  else if(action==="returnGame"&&handle)showGame();
  else if(action==="clear"){if(window.confirm("Να διαγραφούν όλες οι παρτίδες και η πρόοδος του Epitaphios 2.0 από τη συσκευή και τη μνήμη;")){ensurePersistence().clear();handle=null;endedId=null;progress();}}
  else command(action,Number(el.dataset.index));
}
main.addEventListener("click",e=>{const el=e.target.closest("[data-action]");if(!el||el.disabled)return;try{act(el.dataset.action,el);}catch(err){console.error(err);error("Η ενέργεια δεν ολοκληρώθηκε: "+err.message);}});
main.addEventListener("change",e=>{
  const x=e.target;
  if(screen==="setup"){
    if(x.id==="pilot"){$("prepare").disabled=!x.checked;$("resume").disabled=!x.checked;pilot=x.checked;}
    if(x.id==="storage"){$("classStorage").disabled=!x.checked;if(!x.checked)$("classStorage").checked=false;}
    if(x.id==="context"){for(const i of main.querySelectorAll('input[value="K34"],input[value="CONTEXT"]')){i.disabled=!x.checked;if(!x.checked)i.checked=false;}}
    if(x.name||x.id==="context")for(const key of ["unit_id","primary_category","teaching_mode","difficulty"]){const n=main.querySelectorAll(`input[name="${key}"]:checked:not(:disabled)`).length;$("count-"+key).textContent=n?"("+n+" επιλογές)":"(όλες)";}
  }else if(screen==="plan"&&x.dataset.plan!==undefined){$("start-"+x.dataset.plan).disabled=!x.checked;}
  else if(screen==="results"&&x.id==="missedOnly"){showOnlyMissed=x.checked;results(engine.view(handle),"missedOnly");}
});
$("home").addEventListener("click",()=>{if(engine)leave();});
$("progressNav").addEventListener("click",()=>{if(!engine)return;if(screen==="game"){if(!window.confirm("Προβολή προόδου; Το χρονόμετρο συνεχίζει, εάν είναι ενεργό."))return;engine.view(handle);persistence.saveActive(handle);}progress();});
$("helpNav").addEventListener("click",()=>openAux(help));
$("reportsNav").addEventListener("click",()=>openAux(showReports));
$("contrast").addEventListener("click",()=>{const active=document.documentElement.classList.toggle("high-contrast");$("contrast").setAttribute("aria-pressed",String(active));});
document.addEventListener("keydown",e=>{
  const action=keyboardAction(e,screen,renderedPhase);
  if(!action)return;
  if(action.type==="select"){e.preventDefault();command("select",action.index);}
  else if(action.type==="primary"){const p=$("primary");if(p&&!p.disabled){e.preventDefault();p.click();}}
  else if(action.type==="leave"){e.preventDefault();leave();}
});
async function loadPayload(){
  // Offline builder embeds the exact bytes as base64; hosted release uses the unchanged repository data.
  if($("embedded-bank")&&$("embedded-rules")){
    const decode=id=>Uint8Array.from(atob($(id).textContent.trim()),c=>c.charCodeAt(0));
    return [decode("embedded-bank"),JSON.parse(new TextDecoder().decode(decode("embedded-rules")))];
  }
  const [b,r]=await Promise.all([fetch(new URL("../data/revised-stage10/questions.json",import.meta.url)),fetch(new URL("../data/revised-stage10/game-rules.json",import.meta.url))]);
  if(!b.ok||!r.ok)throw new Error("Δεν βρέθηκαν τα δεδομένα παιχνιδιού.");
  return [await b.arrayBuffer(),await r.json()];
}
async function init(){
  try{
    const [bytes,r]=await loadPayload();rules=r;engine=await createEngine(bytes,rules);if(rules.bank.revision!==BANK_REVISION)throw new Error("Μη συμβατή αναθεώρηση της τράπεζας ερωτήσεων.");
    config={filters:{},includeContext:false};setMode("practice");setup();
  }catch(err){
    console.error(err);
    viewPage(`<section class="panel"><h1 id="screen-title" tabindex="-1">Δεν ήταν δυνατή η εκκίνηση</h1>${note(err.message,"error")}<p>Χρησιμοποίησε HTTPS, localhost ή το φορητό αρχείο v1.0.1-rc.4. Η ακεραιότητα της τράπεζας είναι απαραίτητη για την έναρξη.</p><button class="btn secondary" type="button" id="retry">Δοκιμή ξανά</button></section>`,"error");
    $("retry").addEventListener("click",()=>location.reload());
  }
}
init();
