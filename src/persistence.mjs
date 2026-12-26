/** Explicit opt-in local storage; always usable in memory.
 * The UI must ask the user before enabling optIn/classroomOptIn.
 * A clear operation explicitly removes only this project's own keys.
 */
import {MODES} from "./engine.mjs";
export const RELEASE_NAMESPACE="release-1.0.1-rc.4";
const PREFIXES=Object.freeze({alpha:"epitaphios2:v1:",beta:"epitaphios2:beta:v1:",release:"epitaphios2:release:v1:",[RELEASE_NAMESPACE]:"epitaphios2:"+RELEASE_NAMESPACE+":v1:"});
const modes=new Set(MODES);
const assert=(ok,m)=>{if(!ok)throw new Error(m);};
const checkMode=mode=>{assert(modes.has(mode),"Άγνωστος τρόπος παιχνιδιού.");return mode;};
export function createPersistence(engine,{optIn=false,classroomOptIn=false,storage,namespace="alpha"}={}){
  assert(Object.hasOwn(PREFIXES,namespace),"Μη έγκυρος χώρος αποθήκευσης.");
  const prefix=PREFIXES[namespace];
  const activeKey=mode=>prefix+"active:"+mode;
  const progressKey=mode=>prefix+"progress:"+mode;
  assert(typeof optIn==="boolean"&&typeof classroomOptIn==="boolean","Μη έγκυρη επιλογή τοπικής αποθήκευσης.");
  const memory=new Map(),notices=new Set();
  let disk=null;
  const getStorage=()=>storage??globalThis.localStorage;
  if(optIn){
    try {
      disk=getStorage();
      if(!disk||typeof disk.getItem!=="function"||typeof disk.setItem!=="function"||typeof disk.removeItem!=="function")throw new Error();
      // Read a known project key only; no probe write or access to other keys.
      disk.getItem(activeKey("practice"));
    }catch{disk=null;notices.add("Η τοπική αποθήκευση δεν είναι διαθέσιμη. Η πρόοδος μένει στη μνήμη.");}
  }
  const shouldPersist=mode=>optIn&&!!disk&&(mode!=="classroom"||classroomOptIn);
  const failed=()=>{disk=null;notices.add("Η τοπική αποθήκευση δεν είναι διαθέσιμη. Συνεχίζεται η λειτουργία στη μνήμη.");};
  function write(key,mode,value){
    memory.set(key,value);
    if(shouldPersist(mode))try{disk.setItem(key,value);}catch{failed();}
  }
  function read(key,mode){
    if(memory.has(key))return memory.get(key);
    if(shouldPersist(mode))try{const v=disk.getItem(key);if(v!==null)memory.set(key,v);return v;}catch{failed();}
    return null;
  }
  function remove(key,mode){
    // Tombstone prevents stale disk state from resurfacing after a failed removal.
    memory.set(key,null);
    if(shouldPersist(mode))try{disk.removeItem(key);}catch{failed();}
  }
  function saveActive(handle){
    const raw=engine.serialize(handle),s=JSON.parse(raw),mode=checkMode(s.settings.mode);
    if(s.phase==="complete"){remove(activeKey(mode),mode);return {persisted:false,completed:true};}
    write(activeKey(mode),mode,raw);return {persisted:shouldPersist(mode),completed:false};
  }
  function loadActive(mode,now=Date.now()){
    checkMode(mode);const raw=read(activeKey(mode),mode);if(!raw)return null;
    try{const parsed=JSON.parse(raw);assert(parsed.settings.mode===mode,"Μη έγκυρος τρόπος.");const h=engine.restore(raw,now);return h;}
    catch{remove(activeKey(mode),mode);notices.add("Η αποθηκευμένη συνεδρία δεν αντιστοιχεί στην τρέχουσα τράπεζα ή είναι μη έγκυρη.");return null;}
  }
  function discardActive(mode){checkMode(mode);remove(activeKey(mode),mode);}
  function saveProgress(progress){
    const p=engine.validateProgress(progress);
    for(const mode of MODES)write(progressKey(mode),mode,JSON.stringify({version:p.version,bankHash:p.bankHash,data:p.modes[mode]}));
  }
  function loadProgress(){
    const p=engine.emptyProgress();
    for(const mode of MODES){
      const raw=read(progressKey(mode),mode);if(!raw)continue;
      try{
        const row=JSON.parse(raw);assert(row.version===p.version&&row.bankHash===p.bankHash,"Ασυμβίβαστη τράπεζα.");
        const candidate=JSON.parse(JSON.stringify(p));candidate.modes[mode]=row.data;engine.validateProgress(candidate);p.modes[mode]=candidate.modes[mode];
      }catch{remove(progressKey(mode),mode);notices.add("Μη συμβατή τοπική πρόοδος απορρίφθηκε ("+mode+").");}
    }
    return p;
  }
  function finish(handle){
    const progress=engine.recordProgress(handle,loadProgress());saveProgress(progress);saveActive(handle);return progress;
  }
  function clear(){
    memory.clear();
    for(const mode of MODES){memory.set(activeKey(mode),null);memory.set(progressKey(mode),null);}
    // This is a separate, explicit reset operation, including when opt-in is off.
    try{const d=getStorage();if(d)for(const mode of MODES){d.removeItem(activeKey(mode));d.removeItem(progressKey(mode));}}
    catch{disk=null;notices.add("Δεν ήταν δυνατή η διαγραφή από την τοπική αποθήκευση. Η μνήμη της εφαρμογής διαγράφηκε.");}
  }
  const status=()=>({optIn,localAvailable:!!disk,classroomPersistent:shouldPersist("classroom"),notices:[...notices]});
  return Object.freeze({saveActive,loadActive,discardActive,saveProgress,loadProgress,finish,clear,status});
}
