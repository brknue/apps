// Run from apps with sibling checkouts. No network or dependencies needed.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const origin='https://brknue.github.io';
const pages=['Claude','apps','websites','learning','games','research','DIY','extensions','OLLM','crbhub'];
const root=name=>join('..',name,['OLLM','crbhub'].includes(name)?'docs':'');
const checked=new Set();
function check(href, base='/apps/'){
  const url=new URL(href,origin+base);
  assert.equal(url.origin,origin);
  const [,repo,...parts]=decodeURIComponent(url.pathname).split('/');
  assert(pages.includes(repo),'Unexpected site '+href);
  if(!parts.at(-1))parts[parts.length-1]='index.html';
  let dir=root(repo);
  for(const name of parts){
    assert(name && name!=='.' && name!=='..' && !name.includes('\\') && readdirSync(dir).includes(name),'Missing or incorrectly capitalized '+href+' from '+base);
    dir=join(dir,name);
  }
  checked.add(dir);
  return dir;
}
const entries=JSON.parse(readFileSync('directory.json','utf8'));
const urls=new Set();
const catalog=readFileSync('../games/js/catalog.js','utf8');
for(const [group,title,path] of entries){
  assert(group && title && path.startsWith('/') && !urls.has(path),'Invalid entry '+path);
  urls.add(path);
  check(path);
  if(path.startsWith('/games/#play/')){
    const id=path.split('/').pop();
    assert(catalog.includes("id: '"+id+"'"),'Unknown game '+id);
    check('/games/games/'+id+'.js');
  }
}
for(const page of [...pages,'apps/secondbrain','apps/news','apps/crimson','apps/arachne','apps/crbhub','OLLM/docs.html','apps/notes','apps/tasks','apps/units','apps/budget','apps/timer','apps/split','apps/cards','apps/calc','apps/typing','apps/passwords']){
  const base='/'+page+(page.endsWith('.html')?'':'/');
  const html=readFileSync(check(base),'utf8');
  assert(html.includes('/apps/directory.js') && html.includes('href="/DIY/"') && html.includes('href="/extensions/"'),'Missing navigation on '+base);
  for(const [,href] of html.matchAll(/(?:href|src)="(\/[^/"][^"]*)"/g))check(href,base);
}
console.log('Verified',urls.size,'entries and',checked.size,'distinct files.');
