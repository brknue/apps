// Run node build-directory.mjs inside apps, with the other repos checked out beside it.
import {readFileSync,writeFileSync} from 'node:fs';
function build(files){
  const entries = [], add=(group,title,path,hint='')=>{
    if(!title||!/^\/(?!\/)/.test(path)||entries.some(item=>item[2]===path))throw new Error('Bad or duplicate path '+path);
    entries.push([group,title,path,hint.replace(/\\'/g,"'").slice(0,125)]);
  };
  for(const [name,path] of Object.entries({Projects:'Claude',Apps:'apps',Learning:'learning',Websites:'websites',Games:'games',Research:'research',DIY:'DIY',OLLM:'OLLM',Crimson:'apps/crimson/renderer',CrbHub:'crbhub'}))add('Sites',name,'/'+path+'/');
  add('Sites','OLLM documentation','/OLLM/docs.html','User guides, installation, models and releases');
  const sections=files['Claude/plain/sections.js'];
  for(const m of files['Claude/plain/projects.js'].matchAll(/^    id: '([^']+)', name: '([^']+)', entry: '[^']+', open: '([^']+)'[^\n]*\n[\s\S]*?^      en: ['"](.+)/gm)){
    const [,id,name,open,description]=m;
    if(id==='crbpdf')continue;
    const group=['Apps','Games','Learning','Websites'].find(g=>sections.split(g.toLowerCase()+': [')[1]?.split(']')[0].includes("'"+id+"'"))||'Projects';
    add(group,name,open.startsWith('https:')?'/Claude/#'+id:'/Claude/'+open,description.replace(/['"],?$/,''));
  }
  for(const m of files['apps/i18n.js'].matchAll(/\{ id: '([^']+)', name: '([^']+)', tag: '(\w+)', url: '([^']+)'/g)){
    if(m[1]==='crbhub')continue;
    const info=files['apps/i18n.js'].split(m[3]+": '")[1]?.split("',")[0].split("'\n")[0]||'';
    add('Apps',m[2],m[4],info);
  }
  for(const t of JSON.parse(files['learning/tools.js'].split('window.LEARNING_TOOLS = ')[1].trim().replace(/;$/,'')))add('Learning',t.title,'/learning/'+t.id+'/',t.tag+' · '+t.desc);
  for(const m of files['games/js/catalog.js'].matchAll(/id: '([^']+)', c: \d+, min: (\d+), max: (\d+).*?n: \{ en: '([^']+)'/g))add('Games',m[4],'/games/#play/'+m[1],m[2]===m[3]?m[2]+(m[2]==='1'?' player':' players'):m[2]+'–'+m[3]+' players');
  for(const p of JSON.parse(files['research/papers.json'])){
    if(p.paper)add('Research',p.title,'/research/'+p.paper,p.topic+' · PDF');
    if(p.easy)add('Research',p.title+' · Easy','/research/'+p.easy,p.topic+' · PDF');
  }
  add('Websites','Seltene Erden','/websites/seltene-erden/','Interactive 3D presentation');
  add('Websites','GamePulse','/Claude/gamepulse/','Discover PC, mobile and console games');
  add('Apps','Random Team Generator','/Claude/team-generator/','Shuffle groups with custom rules and export as PDF');
  add('Websites','Search','/websites/search/','Search every CRB app, lesson, game, paper and site');
  add('Websites',"What's new",'/websites/whatsnew/','Releases and latest changes of every CRB site');
  add('Learning','Daily 5','/learning/daily/','Five mixed questions a day from the tools you use');
  add('Learning','Worksheets','/learning/worksheet/','Print any quiz as a worksheet with an answer key');
  add('Learning','Quiz Battle','/learning/battle/','Race a friend through the same 10 questions');
  add('Games','Weekly league','/games/#league','Friends\' daily-challenge results on one scoreboard');
  add('Research','Zeitleiste','/research/timeline/','Key events from all research papers on one page');
  add('Research','Rohstoff-Karte','/research/map/','World map of the raw materials in the research papers');
  return entries;
}
const files=Object.fromEntries(["apps/i18n.js","Claude/plain/sections.js","Claude/plain/projects.js","learning/tools.js","games/js/catalog.js","research/papers.json"].map(p=>[p,readFileSync('../'+p,'utf8')]));
const entries=build(files);
if(entries.length<150)throw new Error('Unexpected catalog shrinkage. Review the input formats.');
writeFileSync('directory.json',JSON.stringify(entries)+'\n');
