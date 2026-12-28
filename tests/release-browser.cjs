/** Browser E2E tests for Stage 7. npm install --no-save playwright; npx playwright install chromium.
 * Optionally set CHROME_PATH (installed Chromium/Chrome headless shell).
 * Run node --test tests/release-browser.cjs. No telemetry or remote resource requests.
 */
const {test,before,after}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");
const path=require("node:path");
const http=require("node:http");
const os=require("node:os");
const {execFileSync}=require("node:child_process");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,"..");
let browser,server,url,offline,tmp;
const contentTypes={".html":"text/html; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json; charset=utf-8"};
before(async()=>{
  server=http.createServer(async(req,res)=>{
    const pathname=new URL(req.url,"http://localhost").pathname;
    if(!pathname.startsWith("/Epitaphios-2.0/")){res.writeHead(404);return res.end();}
    const rel=pathname.slice("/Epitaphios-2.0/".length).replace(/\/$/,"/index.html") || "index.html";
    const file=path.resolve(root,rel);if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
    try{const b=await fs.readFile(file);res.writeHead(200,{"Content-Type":contentTypes[path.extname(file)]??"application/octet-stream"});res.end(b);}
    catch{res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));url="http://127.0.0.1:"+server.address().port+"/Epitaphios-2.0/";
  tmp=await fs.mkdtemp(path.join(os.tmpdir(),"epitaphios-release-"));offline=path.join(tmp,"Epitaphios_2.0_v1.0.2-rc.2.html");
  execFileSync(process.execPath,[path.join(root,"scripts/build-release.mjs"),offline]);
  browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
});
after(async()=>{await browser?.close();await new Promise(resolve=>server?.close(resolve));if(tmp)await fs.rm(tmp,{recursive:true,force:true});});
async function withPage(run,{viewport={width:1440,height:1000},offlineMode=false}={}){
  const c=await browser.newContext({viewport,acceptDownloads:true});const p=await c.newPage();p.setDefaultTimeout(10000);p.setDefaultNavigationTimeout(15000);const errors=[],external=[],consoleErrors=[];
  p.on("console",message=>{if(message.type()==="error")consoleErrors.push(message.text());});
  p.on("request",r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(url))external.push(r.url());});
  p.on("pageerror",err=>errors.push(err.message));
  try{
    await p.goto(offlineMode?require("node:url").pathToFileURL(offline).href:url);
    await p.locator("#pilot").waitFor({timeout:20000});await run(p,c);
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  }catch(err){
    console.error("Browser diagnostic:",JSON.stringify({url:p.url(),heading:await p.locator("#screen-title").textContent({timeout:1000}).catch(()=>null),alert:await p.locator("#error").textContent({timeout:1000}).catch(()=>null),errors,consoleErrors}));throw err;
  }finally{await c.close();}
}
async function approved(p,mode="practice",length=5,timer=0,teams=2){
  await p.locator('[data-mode="'+mode+'"]').click();await p.locator("#length").selectOption(String(length));
  if(mode!=="practice")await p.locator("#timerSeconds").selectOption(String(timer));
  if(mode==="classroom")await p.locator("#teams").selectOption(String(teams));
  await p.locator("#pilot").check();
}
async function start(p){await p.locator("#prepare").click();assert.equal(await p.locator("#start-0").count(),1,"Η ζητούμενη σύνθεση πρέπει να είναι διαθέσιμη");await p.locator("#start-0").click();await p.locator("#screen-title").waitFor();}
async function choose(p,i=0){await p.locator("#opt-"+i).click();await p.locator("#primary").click();}
async function assertNoOverflow(p){assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);}
async function screenshot(p,name){if(process.env.ALPHA_SCREENSHOTS){await fs.mkdir(process.env.ALPHA_SCREENSHOTS,{recursive:true});await p.screenshot({path:path.join(process.env.ALPHA_SCREENSHOTS,name+".png"),fullPage:true});}}
test("setup: consent gate, original UI, keyboard and desktop layout",async()=>withPage(async p=>{
  assert.match(await p.locator("footer").innerText(),/v1\.0\.2-rc\.2\s*·/);assert.equal(await p.locator("#prepare").isDisabled(),true);assert.equal(await p.locator("#resume").isDisabled(),true);
  assert.equal(await p.locator("#storage").isChecked(),false);assert.equal(await p.locator("#classStorage").isDisabled(),true);
  assert.equal(await p.locator('input[value="K34"]').isDisabled(),true);assert.equal(await p.locator('input[value="CONTEXT"]').isDisabled(),true);
  await assertNoOverflow(p);await screenshot(p,"desktop-setup");
  await p.locator("#contrast").click();assert.equal(await p.locator("#contrast").getAttribute("aria-pressed"),"true");await p.locator("#contrast").click();
  await approved(p);await start(p);assert.equal(await p.locator(".feedback").count(),0);
  await screenshot(p,"desktop-question");await p.waitForFunction(()=>document.activeElement?.id==="screen-title");await p.locator("#contrast").focus();await p.keyboard.press("2");assert.equal(await p.locator("#opt-1").getAttribute("aria-pressed"),"false");await p.locator("#screen-title").focus();await p.keyboard.press("2");assert.equal(await p.locator("#opt-1").getAttribute("aria-pressed"),"true");
  await p.waitForFunction(()=>document.activeElement?.id==="opt-1");await p.keyboard.press("Enter");await p.locator(".feedback").waitFor();await screenshot(p,"desktop-feedback");
  assert.match(await p.locator(".feedback").innerText(),/Σωστή επιλογή:/);
  assert.equal(await p.evaluate(()=>localStorage.length),0);
}));
test("practice: full 5-question game, review, accuracy, CSV, progress",async()=>withPage(async p=>{
  await approved(p);await start(p);
  for(let i=0;i<5;i++){if(i===0)await p.locator('[data-action="pass"]').click();else await choose(p,i%4);await p.locator(".feedback").waitFor();await p.locator("#primary").click();}
  await p.getByRole("heading",{name:"Ολοκλήρωση παρτίδας"}).waitFor();
  assert.equal(await p.locator(".review-item").count(),5);await p.locator("#missedOnly").check();assert.ok(await p.locator(".review-item").count()<6);assert.ok(await p.locator(".review-item").count()>=1);
  const event=p.waitForEvent("download");await p.locator('[data-action="csv"]').click();const dl=await event;assert.equal(dl.suggestedFilename(),"Epitaphios_2.0_v1.0.2-rc.2_results.csv");
  const dest=await dl.path();const csv=await fs.readFile(dest,"utf8");assert.match(csv,/question_id/);assert.equal(csv.trim().split("\r\n").length,6);
  await screenshot(p,"desktop-results");await p.locator('[data-action="progress"]').click();assert.match(await p.locator(".mode-grid article").first().innerText(),/1\s+Ολοκληρωμένες παρτίδες/);
}));
test("challenge: assistance, no double aid, same-slot swap, score",async()=>withPage(async p=>{
  await approved(p,"challenge",6);await start(p);
  await p.locator('[data-action="twoOptions"]').click();assert.equal(await p.locator(".option.removed").count(),2);assert.equal(await p.locator('[data-action="swap"]').isDisabled(),true);
  const available=p.locator(".option:not(:disabled)").first();await available.click();await p.locator("#primary").click();assert.match(await p.locator(".feedback").innerText(),/60%/);await p.locator("#primary").click();
  const old=await p.locator("#screen-title").innerText();await p.locator('[data-action="swap"]').click();assert.notEqual(await p.locator("#screen-title").innerText(),old);
  assert.equal(await p.locator('[data-action="twoOptions"]').isDisabled(),true);
  for(let i=1;i<6;i++){await choose(p);await p.locator("#primary").click();}
  await p.getByRole("heading",{name:"Ολοκλήρωση παρτίδας"}).waitFor();assert.match(await p.locator(".result-grid").innerText(),/Ποσοστό βαθμολογίας/);
}));
test("classroom: four rounds, two teams, teacher reveal, equal maxima, shared-device only",async()=>withPage(async p=>{
  await approved(p,"classroom",4);await start(p);
  for(let i=0;i<8;i++){
    assert.match(await p.locator(".team.current").innerText(),new RegExp("Ομάδα "+(i%2?"Β":"Α")));
    await choose(p);assert.equal(await p.locator(".feedback").count(),0);
    assert.match(await p.locator("#primary").innerText(),/Αποκάλυψη/);await p.locator("#primary").click();
    await p.locator(".feedback").waitFor();await p.locator("#primary").click();
  }
  await p.getByRole("heading",{name:"Ολοκλήρωση παρτίδας"}).waitFor();assert.equal(await p.locator(".team").count(),2);assert.match(await p.locator(".team-strip").innerText(),/Θέση/);assert.equal(await p.evaluate(()=>localStorage.length),0);
}));
test("timed classroom: explicit teacher start, expiration locks without revealing",async()=>withPage(async p=>{
  await p.clock.install();await approved(p,"classroom",4,30);await start(p);
  assert.equal(await p.locator(".option").count(),0);assert.match(await p.locator("#primary").innerText(),/έναρξη χρόνου/);
  await p.locator("#primary").click();await p.locator("#remaining").waitFor();
  await p.clock.fastForward(31000);await p.getByText("Η απάντηση κλειδώθηκε.",{exact:false}).first().waitFor();
  assert.equal(await p.locator(".feedback").count(),0);await p.locator("#primary").click();
  assert.match(await p.locator(".feedback").innerText(),/Έληξε ο χρόνος/);
}));
test("strict scope: impossible filters, optional context, shorter alternative requires confirmation",async()=>withPage(async p=>{
  await approved(p,"practice",20);
  await p.locator("details.filter").nth(0).locator("summary").click();await p.locator('input[value="K35"]').check();
  await p.locator("details.filter").nth(1).locator("summary").click();await p.locator('input[value="GRAMMAR"]').check();
  await p.locator("#prepare").click();assert.equal(await p.locator('[data-action="start"]').count(),0);
  await p.locator('[data-action="setup"]').click();await p.locator('[data-action="resetFilters"]').click();
  await p.locator("#context").check();await p.locator("details.filter").nth(0).locator("summary").click();await p.locator('input[value="K34"]').check();
  await p.locator("#prepare").click();assert.match(await p.locator(".plan h3").innerText(),/Μικρότερη/);
  assert.equal(await p.locator("#start-0").isDisabled(),true);await p.locator("#accept-0").check();await p.locator("#start-0").click();
  assert.match(await p.locator(".question-meta .unit").innerText(),/δημόσια ταφή/);
}));
test("persistent opt-in: reload, resume selected option, clear project-only data",async()=>withPage(async(p,c)=>{
  await approved(p);await p.locator("#storage").check();await start(p);await p.locator("#opt-2").click();
  const prompt=await p.locator("#screen-title").innerText();assert.ok(await p.evaluate(()=>localStorage.length>0));
  await p.evaluate(()=>localStorage.setItem("other-app","keep"));await p.reload();await p.locator("#pilot").waitFor();
  await approved(p);await p.locator("#storage").check();await p.locator("#resume").click();
  assert.equal(await p.locator("#screen-title").innerText(),prompt);assert.equal(await p.locator("#opt-2").getAttribute("aria-pressed"),"true");
  p.once("dialog",d=>d.accept());await p.locator("#progressNav").click();p.once("dialog",d=>d.accept());await p.locator('[data-action="clear"]').click();
  assert.equal(await p.evaluate(()=>localStorage.getItem("other-app")),"keep");assert.equal(await p.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith("epitaphios2:release-1.0.2-rc.2:v1:"))),false);
}));
test("responsive 390px mobile: no horizontal overflow, touch targets, complete flow",async()=>withPage(async p=>{
  await assertNoOverflow(p);await screenshot(p,"mobile-setup");await approved(p);await start(p);await assertNoOverflow(p);
  assert.ok((await p.locator("#opt-0").boundingBox()).height>=44);await screenshot(p,"mobile-question");
  await choose(p);await assertNoOverflow(p);await screenshot(p,"mobile-feedback");
},{viewport:{width:390,height:844}}));
test("offline single-file: no HTTP requests, authentic question, feedback",async()=>withPage(async p=>{
  const requests=[];p.on("request",r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
  await p.context().setOffline(true);await p.reload();await p.locator("#pilot").waitFor();await approved(p,"practice",5);await start(p);await choose(p);
  assert.match(await p.locator(".feedback").innerText(),/Σωστή επιλογή/);assert.deepEqual(requests,[]);
},{offlineMode:true}));
test("individual storage consent does not persist classroom data",async()=>withPage(async p=>{
  await approved(p,"classroom",4);await p.locator("#storage").check();assert.equal(await p.locator("#classStorage").isChecked(),false);
  await start(p);assert.match(await p.locator(".game-grid aside").innerText(),/Ομαδική πρόοδος μόνο στη μνήμη/);
  await choose(p);await p.locator("#primary").click();
  assert.equal(await p.evaluate(()=>Object.keys(localStorage).some(k=>k.endsWith(":classroom"))),false);
  await screenshot(p,"desktop-classroom");
}));
test("explicit classroom storage and four team labels",async()=>withPage(async p=>{
  await approved(p,"classroom",4,0,4);await p.locator("#storage").check();await p.locator("#classStorage").check();await start(p);
  assert.deepEqual(await p.locator(".team > span:first-child").allTextContents(),["Ομάδα Α · σειρά της","Ομάδα Β","Ομάδα Γ","Ομάδα Δ"]);
  for(let i=0;i<4;i++){assert.match(await p.locator(".team.current").innerText(),new RegExp("Ομάδα "+["Α","Β","Γ","Δ"][i]));await choose(p);await p.locator("#primary").click();await p.locator("#primary").click();}
  assert.equal(await p.evaluate(()=>Object.keys(localStorage).some(k=>k.endsWith(":classroom"))),true);
}));
test("challenge timer expiration, automatic feedback, no duplicate result",async()=>withPage(async p=>{
  await p.clock.install();await approved(p,"challenge",6,30);await start(p);await p.locator("#remaining").waitFor();
  await p.clock.fastForward(31000);await p.locator(".feedback").waitFor();assert.match(await p.locator(".feedback").innerText(),/Έληξε ο χρόνος/);
  assert.equal(await p.locator('[aria-label="Ολοκλήρωση παρτίδας"]').getAttribute("aria-valuenow"),"1");
  await p.clock.fastForward(31000);assert.equal(await p.locator('[aria-label="Ολοκλήρωση παρτίδας"]').getAttribute("aria-valuenow"),"1");
}));
test("v1.0.2-rc.2: question flags after reveal, deduplicate, anonymized CSV, removal",async()=>withPage(async p=>{
  await approved(p);await start(p);assert.equal(await p.locator(".report-box").count(),0);
  await choose(p);await p.locator(".report-box summary").click();await p.locator("[data-report-reason]").selectOption("key");await p.locator('[data-action="flag"]').click();
  assert.match(await p.locator("[data-report-status]").innerText(),/καταχωρίστηκε/);await p.locator('[data-action="flag"]').click();
  assert.match(await p.locator("[data-report-status]").innerText(),/ήδη/);
  p.once("dialog",d=>d.accept());await p.locator("#reportsNav").click();await p.getByRole("heading",{name:"Αναφορές ερωτήσεων"}).waitFor();
  assert.equal(await p.locator(".report-table tbody tr").count(),1);
  const event=p.waitForEvent("download");await p.locator('[data-action="reportCSV"]').click();const dl=await event;
  assert.equal(dl.suggestedFilename(),"Epitaphios_2.0_v1.0.2-rc.2_question_reports.csv");
  const csv=await fs.readFile(await dl.path(),"utf8");assert.match(csv,/"1\.0\.2-rc\.2","EPT-[^"]+","key","practice"/);
  assert.equal(csv.trim().split("\r\n").length,2);assert.equal(await p.evaluate(()=>localStorage.length),0);
  await p.locator('[data-action="removeReport"]').click();assert.equal(await p.locator('[data-action="reportCSV"]').isDisabled(),true);
  await p.locator('[data-action="returnGame"]').click();assert.equal(await p.locator(".feedback").count(),1);
  await screenshot(p,"release-feedback");
}));
test("v1.0.2-rc.2: reports remain hidden before teacher reveal",async()=>withPage(async p=>{
  await approved(p,"classroom",4);await start(p);await choose(p);assert.equal(await p.locator(".report-box").count(),0);await p.locator("#primary").click();assert.equal(await p.locator(".report-box").count(),1);
}));
test("v1.0.2-rc.2: isolated storage cannot erase Alpha or Beta data",async()=>withPage(async p=>{
  await p.evaluate(()=>{localStorage.setItem("epitaphios2:v1:active:practice","old-alpha-session");localStorage.setItem("epitaphios2:beta:v1:active:practice","old-beta-session");localStorage.setItem("epitaphios2:release-1.0.1-rc.2:v1:active:practice","old-rc2-session");localStorage.setItem("epitaphios2:release-1.0.1-rc.3:v1:active:practice","old-rc3-session");localStorage.setItem("epitaphios2:release-1.0.1-rc.4:v1:active:practice","old-rc4-session");localStorage.setItem("epitaphios2:release-1.0.1:v1:active:practice","old-stable-session");});
  await approved(p);await p.locator("#storage").check();await start(p);assert.equal(await p.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith("epitaphios2:release-1.0.2-rc.2:v1:"))),true);
  p.once("dialog",d=>d.accept());await p.locator("#progressNav").click();p.once("dialog",d=>d.accept());await p.locator('[data-action="clear"]').click();
  assert.equal(await p.evaluate(()=>localStorage.getItem("epitaphios2:v1:active:practice")),"old-alpha-session");
  assert.equal(await p.evaluate(()=>localStorage.getItem("epitaphios2:beta:v1:active:practice")),"old-beta-session");
  assert.equal(await p.evaluate(()=>localStorage.getItem("epitaphios2:release-1.0.1-rc.2:v1:active:practice")),"old-rc2-session");
  assert.equal(await p.evaluate(()=>localStorage.getItem("epitaphios2:release-1.0.1-rc.3:v1:active:practice")),"old-rc3-session");
  assert.equal(await p.evaluate(()=>localStorage.getItem("epitaphios2:release-1.0.1-rc.4:v1:active:practice")),"old-rc4-session");
  assert.equal(await p.evaluate(()=>localStorage.getItem("epitaphios2:release-1.0.1:v1:active:practice")),"old-stable-session");
  assert.equal(await p.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith("epitaphios2:release-1.0.2-rc.2:v1:"))),false);
}));
test("v1.0.2-rc.2: compact 320px layout and keyboard help",async()=>withPage(async p=>{
  await assertNoOverflow(p);await p.locator("#helpNav").click();await p.getByRole("heading",{name:"Οδηγίες χρήσης"}).waitFor();
  await assertNoOverflow(p);await p.locator("#screen-title").focus();await p.keyboard.press("Escape");await p.locator("#pilot").waitFor();await approved(p);await start(p);await choose(p);await p.locator(".report-box summary").click();await assertNoOverflow(p);await screenshot(p,"release-mobile320");
},{viewport:{width:320,height:780}}));
test("v1.0.2-rc.2: projection resolution, four-group turn visibility",async()=>withPage(async p=>{
  await approved(p,"classroom",4,0,4);await start(p);await assertNoOverflow(p);assert.equal(await p.locator(".team").count(),4);await screenshot(p,"release-projection");
},{viewport:{width:1920,height:1080}}));
