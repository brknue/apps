// Runs every Atlas OSINT tool against the live services (needs internet). Usage: node test/tools.test.mjs
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const js=html.slice(html.indexOf('<script>')+8,html.indexOf('</script>'));
const part=js.slice(js.indexOf('const providers='),js.indexOf('const blank='))+js.slice(js.indexOf('// ---- Atlas 3'),js.indexOf('function drawRows'))+'\nconst asText=out=>out.rows.map(r=>r.filter(Boolean).join(" | ")).join("\\n");\nreturn {tools,runTool,asText};';
// Same User-Agent the Atlas host sends.
const f0=fetch;globalThis.fetch=(u,o={})=>f0(u,{...o,headers:{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) CRB-Atlas/3.0',...o.headers}});
globalThis.window={};globalThis.localStorage={getItem:()=>null};
const {tools,runTool,asText}=new Function('el','btn','link',part)();
const samples={whois:'github.com',dns:'github.com',subdomains:'example.com',ip:'8.8.8.8',headers:'https://github.com',wayback:'example.com',username:'torvalds',github:'torvalds',geocode:'Eiffel Tower',news:'earthquake',cve:'CVE-2024-3094',research:'open source intelligence'};
let fail=0;
for(const t of tools){if(t.id==='page')continue;const t0=Date.now();
 try{const r=await runTool(t.id,samples[t.id]);const ok=r.rows.length>0;if(!ok)fail++;console.log((ok?'PASS ':'EMPTY')+' '+t.id.padEnd(11)+String(Date.now()-t0).padStart(6)+'ms '+r.rows.length+' rows · '+asText(r).split('\n')[0].slice(0,90))}
 catch(e){fail++;console.log('FAIL  '+t.id.padEnd(11)+' '+e.message.slice(0,160))}}
console.log(fail?fail+' tool(s) failed':'all tools passed');process.exit(fail?1:0);
