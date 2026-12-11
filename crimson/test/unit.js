'use strict';
// Quick checks for the parts that guard the PC: link allow-list, optimizer task list,
// protected processes, and that the optimizer files are present and plain ASCII.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const links = require('../src/links');
const { _test } = require('../src/system');

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

ok(links.isAllowed('https://brknue.github.io/Claude/'), 'own site');
ok(links.isAllowed('https://github.com/brknue/apps/releases'), 'own GitHub');
ok(!links.isAllowed('http://brknue.github.io/'), 'no http');
ok(!links.isAllowed('https://github.com/someone-else'), 'other GitHub user');
ok(!links.isAllowed('https://evil.example/'), 'other host');
ok(!links.isAllowed('https://brknue.github.io@evil.example/'), 'userinfo trick');
ok(!links.isAllowed('file:///C:/Windows/System32/cmd.exe'), 'no file links');
ok(!links.isAllowed('ms-settings:recovery'), 'no other schemes from the page');

assert.deepStrictEqual(_test.validTasks(['dns', 'temp', 'rm -rf', 'format']), ['temp', 'dns']); n++;
assert.throws(() => _test.validTasks([])); n++;
assert.throws(() => _test.validTasks('temp')); n++;
assert.throws(() => _test.validTasks(['wipe'])); n++;

ok(_test.isProtected('lsass', 700), 'lsass');
ok(_test.isProtected('svchost', 900), 'svchost');
ok(_test.isProtected('anything', 4), 'System pid');
ok(!_test.isProtected('chrome', 4321), 'normal app can be ended');

for (const f of ['CRB-Optimizer.ps1', 'Start-Optimizer.bat', 'README.txt']) {
  const buf = fs.readFileSync(path.join(__dirname, '..', 'optimizer', f));
  ok(buf.every((b) => b < 128), f + ' is ASCII (Windows PowerShell 5 reads it right)');
}
const ps1 = fs.readFileSync(path.join(__dirname, '..', 'optimizer', 'CRB-Optimizer.ps1'), 'utf8');
ok(/\(Split-Path \$full -Leaf\) -ne 'Temp'/.test(ps1), 'temp cleaner refuses non-Temp folders');
ok(!/Remove-Item[^\n]*-Recurse/.test(ps1), 'no recursive deletes');

// Menu data vs. the tools the main process knows: every button must map to a script, and back.
global.window = {};
require('../renderer/data.js');
const D = global.window.CRB_DATA;
const tools = require('../src/tools');
const TOOLS = tools._test.TOOLS;
ok(D.tools.length === 20 && Object.keys(TOOLS).length === 20, '20 tools');
for (const t of D.tools) {
  ok(TOOLS[t.id], 'tool exists: ' + t.id);
  const choices = (t.choices || [['run']]).map((c) => c[0]).sort();
  assert.deepStrictEqual(choices, Object.keys(TOOLS[t.id]).sort(), 'choices of ' + t.id); n++;
  ok(['Clean', 'Check', 'Tweak', 'Fix'].includes(t.group), 'group of ' + t.id);
}
assert.throws(() => tools._test.script('wifi', 'constructor')); n++;
assert.throws(() => tools._test.script('__proto__', 'run')); n++;
assert.throws(() => tools._test.script('rm', 'run')); n++;
for (const id in TOOLS) for (const c in TOOLS[id]) {
  ok(!/Remove-Item[^\n]*-Recurse/.test(TOOLS[id][c]), 'no recursive delete in ' + id);
  ok(!/Format-Volume|Clear-Disk|Remove-Partition|bcdedit|vssadmin/i.test(TOOLS[id][c]), 'nothing destructive in ' + id);
}
// Every link in the menus must pass the allow-list (otherwise the click silently does nothing).
const urls = [
  ...D.apps.map((a) => a.url), ...D.homepages.map((h) => h.url),
  ...D.research.papers.flatMap((p) => [p.p, p.e]), ...D.research.tools.map((x) => x.url), ...D.research.explore.map((x) => x.url),
];
for (const u of urls) ok(links.isAllowed(u), 'allowed link: ' + u);
ok(D.research.explore.length === 8, '8 explore entries');

console.log('ok', n, 'checks');
