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
assert.deepStrictEqual(Object.keys(_test.WEEKLY).sort(), ['off', 'on', 'show']); n++;
ok(!/recycle|cleanmgr/i.test(_test.WEEKLY.on), 'weekly clean never empties the recycle bin');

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
// 'weekly' is handled by system.weeklyClean (it needs the app's data folder), every other tool by tools.js
ok(D.tools.length === 31 && Object.keys(TOOLS).length === 30, '31 menu tools, 30 scripts');
for (const t of D.tools) {
  const known = t.id === 'weekly' ? _test.WEEKLY : TOOLS[t.id];
  ok(known, 'tool exists: ' + t.id);
  const choices = (t.choices || [['run']]).map((c) => c[0]).sort();
  assert.deepStrictEqual(choices, Object.keys(known).sort(), 'choices of ' + t.id); n++;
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

// Updater: version order, picking the release, quoting paths for PowerShell.
const up = require('../src/update')._test;
ok(up.isNewer('1.2.0', '1.1.0') && up.isNewer('1.10.0', '1.9.9') && up.isNewer('2.0.0', '1.99.99'), 'newer');
ok(!up.isNewer('1.1.0', '1.1.0') && !up.isNewer('1.0.9', '1.1.0') && !up.isNewer('x', '1.0.0'), 'not newer');
const rel = (tag, extra) => Object.assign({ tag_name: tag, html_url: 'https://github.com/brknue/apps/releases/tag/' + tag,
  assets: [{ size: 9e7, browser_download_url: 'https://github.com/brknue/apps/releases/download/' + tag + '/Crimson-Windows-' + tag.slice(9) + '.zip' }] }, extra);
const pick = up.pickLatest([
  rel('crimson-v1.0.0'), rel('crimson-v1.10.0', { draft: true }), rel('crimson-v1.3.0', { prerelease: true }),
  rel('crbpdf-v9.0.0'), rel('crimson-v1.2.0'), rel('crimson-v1.1.0'),
  { tag_name: 'crimson-v5.0.0', assets: [{ browser_download_url: 'https://evil.example/Crimson-Windows-5.0.0.zip' }] },
]);
assert.strictEqual(pick.version, '1.2.0', 'newest published crimson release with a real asset'); n++;
ok(up.pickLatest([]) === null && up.pickLatest(null) === null, 'no releases');
ok(up.q("C:\\Users\\O'Brien\\x") === "'C:\\Users\\O''Brien\\x'", 'quotes escaped for PowerShell');

// Download OLLM: only stable brknue/OLLM releases with an installer and a checksum file count.
const ol = require('../src/ollm')._test;
const G = 'https://github.com/brknue/OLLM/releases/download/';
const orel = (tag, extra = {}) => ({ tag_name: tag, draft: false, prerelease: false, html_url: 'https://github.com/brknue/OLLM/releases/tag/' + tag, assets: [
  { browser_download_url: G + tag + '/OLLM-Setup-' + tag.slice(1) + '.exe', name: 'OLLM-Setup-' + tag.slice(1) + '.exe', size: 1e8 },
  { browser_download_url: G + tag + '/SHA256SUMS.txt', name: 'SHA256SUMS.txt', size: 200 }], ...extra });
const best = ol.pickLatest([orel("v0.1.0"), orel("v0.3.0", { prerelease: true }), orel("v0.2.0"), orel("v0.9.0", { assets: [] }),
  { tag_name: 'v1.0.0', assets: [{ browser_download_url: 'https://evil.example/OLLM-Setup-1.0.0.exe' }] }]);
assert.strictEqual(best.version, '0.2.0', 'newest stable OLLM release with installer and checksums'); n++;
ok(ol.pickLatest([]) === null, 'no OLLM releases');
const h = 'a'.repeat(64);
assert.strictEqual(ol.sumFor(h + '  OLLM-Setup-0.2.0.exe\n' + 'b'.repeat(64) + ' *latest.yml', 'OLLM-Setup-0.2.0.exe'), h); n++;
ok(ol.sumFor('garbage', 'OLLM-Setup-0.2.0.exe') === null, 'missing checksum');
ok(links.isAllowed('https://brknue.github.io/OLLM/'), 'OLLM site link allowed');

console.log('ok', n, 'checks');
