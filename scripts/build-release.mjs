/** Build a single local/offline v1.0.1-rc.4 HTML, without dependencies.
 * Exact question bytes are embedded as base64; verification remains active.
 */
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../",import.meta.url));
const read=p=>fs.readFile(path.join(root,p));
const html=(await read("index.html")).toString();
const css=(await read("release/style.css")).toString();
const engine=await read("src/engine.mjs");
const moduleURL=source=>"data:text/javascript;base64,"+Buffer.from(source).toString("base64");
const engineUrl=moduleURL(engine);
const persistence=(await read("src/persistence.mjs")).toString().replace('"./engine.mjs"',JSON.stringify(engineUrl));
const app=(await read("release/app.mjs")).toString().replace('"../src/engine.mjs"',JSON.stringify(engineUrl)).replace('"../src/persistence.mjs"',JSON.stringify(moduleURL(persistence))).replace('"../src/keyboard.mjs"',JSON.stringify(moduleURL(await read("src/keyboard.mjs"))));
const bank=(await read("data/revised-stage10/questions.json")).toString("base64");
const rules=(await read("data/revised-stage10/game-rules.json")).toString("base64");
const output=html.replace('<link rel="stylesheet" href="./release/style.css">',()=>'<style>'+css+'</style>')
 .replace('<script type="module" src="./release/app.mjs"></script>',()=>'<script type="application/octet-stream" id="embedded-bank">'+bank+'</script>\n<script type="application/octet-stream" id="embedded-rules">'+rules+'</script>\n<script type="module">'+app.replace(/<\/script/gi,"<\\/script")+'</script>');
const dest=path.resolve(process.argv[2]??path.join(root,"Epitaphios_2.0_v1.0.1-rc.4.html"));
await fs.writeFile(dest,output);console.log(dest+" · "+Buffer.byteLength(output)+" bytes");
