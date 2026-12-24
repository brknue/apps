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

// Optimize this PC: only known uses and only items of the last plan get through.
const boost = require('../src/boost')._test;
assert.deepStrictEqual(boost.validGenres(['work', 'gaming', 'x']), ['gaming', 'work']); n++;
assert.deepStrictEqual(boost.validGenres(['monitor', 'work', 'gaming']), ['gaming', 'work', 'monitor'], 'the monitor is an extra'); n++;
assert.deepStrictEqual(boost.validGenres(['monitor']), ['monitor'], 'and works alone'); n++;
for (const bad of [[], ['x'], ['gaming', 'work', 'code'], ['gaming', 'work', 'code', 'monitor'], 'gaming', null, ["gaming'; calc"]]) { assert.throws(() => boost.validGenres(bad)); n++; }
assert.throws(() => boost.validItems(['power'])); n++;  // no check yet
boost.setLast({ genres: ['work'], driver: null, items: new Map([['power', { id: 'power', done: false }], ['trim', { id: 'trim', done: true }]]) });
assert.deepStrictEqual(boost.validItems(['power', 'trim', "x'; calc"]).map((i) => i.id), ['power']); n++;
assert.throws(() => boost.validItems(['trim'])); n++;
boost.setLast(null);
assert.deepStrictEqual(boost.CLEAN.map((c) => c.id).sort(), _test.validTasks(boost.CLEAN.map((c) => c.id)).sort(), 'the cleaner knows every tick'); n++;
ok(!boost.CLEAN.some((c) => c.id === 'recycle' && c.on), 'the recycle bin is never ticked for you');
const uses = /const USES = \[([\s\S]*?)\n  \];/.exec(fs.readFileSync(path.join(__dirname, '../renderer/menu.js'), 'utf8'))[1];
assert.deepStrictEqual([...uses.matchAll(/\['(\w+)'/g)].map((x) => x[1]), boost.GENRES, 'the menu offers the uses the app knows'); n++;
const bs = fs.readFileSync(path.join(__dirname, '../optimizer/CRB-Boost.ps1'), 'utf8');
ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(bs), 'CRB-Boost.ps1 is plain ASCII');
ok(!/Remove-Item[^\n]*-Recurse|Format-Volume|Clear-Disk|bcdedit|vssadmin/i.test(bs), 'CRB-Boost.ps1 deletes nothing');
ok(!/MpPreference|DisableAntiSpyware|EnableLUA|netsh|NetFirewall|DeviceGuard|HypervisorEnforced|wuauserv/i.test(bs), 'CRB-Boost.ps1 leaves security and updates on');

// Errors are for people: no XML, no encoded script
ok(boost.reason({ code: 1 }, '#< CLIXML\r\n<Objs><S S="Error">Zugriff &lt;verweigert&gt;_x000D__x000A_</S><S S="Error">At line:1_x000D__x000A_</S></Objs>') === 'Zugriff <verweigert>', 'readable error');
for (const e of [{ code: 1 }, { code: 5 }, { killed: true }, { code: 'ENOENT' }]) ok(!/CLIXML|EncodedCommand/.test(boost.reason({ ...e, message: 'Command failed: -EncodedCommand JAB' }, '#< CLIXML\r\n<Objs></Objs>')), 'no gibberish');

// Did the PC get worse? Only new broken parts and more crashes than before count.
const v = (since, before, broken, was) => boost.verdict({ at: 'x', restore: true, broken: was }, { since, before, broken });
ok(!v(0, 0, [], []).worse && !v(2, 3, ['Old printer'], ['Old printer']).worse && !v(0, 0, ['Old printer'], null).worse, 'not worse');
ok(v(1, 0, [], []).worse && v(0, 0, ['Sound'], ['Old printer']).broken[0] === 'Sound', 'worse');
{ // every group of the script has its place in the plan
  const groups = new Set([...bs.matchAll(/Add-Item [^\n]*?'(Drivers|Monitor|Graphics|Windows|Starts with Windows[^']*)'/g)].map((m) => m[1]).concat([...bs.matchAll(/group = '(\w+)'/g)].map((m) => m[1])));
  ok(groups.size >= 4 && [...groups].every((g) => boost.GROUPS.includes(g)), 'groups: ' + [...groups]);
}

// Graphics drivers: the right card, only the maker's own server, only the maker's signature.
const gd = require('../src/gpudriver');
const { amdDate, nvidiaVersion, findCard, NV_URL, AMD_URL, SIGNER } = gd._test;
ok(nvidiaVersion('32.0.16.1742') === '617.42' && nvidiaVersion('31.0.15.3699') === '536.99' && nvidiaVersion('') === null, 'NVIDIA version');
ok(gd.newer('621.47', '617.42') && gd.newer('26.12.1', '26.9.2') && !gd.newer('617.42', '617.42') && !gd.newer('26.9.2', '26.12.1'), 'driver order');
const card = (parent, name, id) => `<LookupValue ParentID="${parent}">\r\n<Name>${name}</Name>\r\n<Value>${id}</Value></LookupValue>`;
const serie = (name, id) => `<LookupValue><Name>${name}</Name><Value>${id}</Value></LookupValue>`;
const cards = card(1, 'GeForce GTX 1060', 10) + card(2, 'GeForce GTX 1060', 20) + card(3, 'GeForce RTX 4070 Laptop GPU', 30) + card(1, 'NVIDIA GeForce RTX 5060', 40) + card(1, 'GeForce RTX 5060 Ti', 50);
const series = serie('GeForce 10 Series', 1) + serie('GeForce 10 Series (Notebooks)', 2) + serie('GeForce RTX 40 Series (Notebooks)', 3);
const id = (name, laptop) => (findCard(cards, series, name, laptop) || {}).id;
ok(id('NVIDIA GeForce GTX 1060', false) === '10' && id('NVIDIA GeForce GTX 1060', true) === '20', 'desktop and laptop card');
ok(id('NVIDIA GeForce RTX 4070 Laptop GPU', false) === '30' && id('NVIDIA GeForce RTX 5060', false) === '40', 'card by its full name');
ok(id('NVIDIA GeForce RTX 9999', false) === undefined, 'unknown card: no driver instead of a wrong one');
ok(NV_URL.test('https://us.download.nvidia.com/Windows/621.47/621.47-desktop-win10-win11-64bit-international-dch-whql.exe'), 'NVIDIA link');
for (const u of ['https://us.download.nvidia.com.evil.example/Windows/621.47/621.47-desktop-x.exe', 'http://us.download.nvidia.com/Windows/621.47/621.47-desktop-x.exe', 'https://us.download.nvidia.com/Windows/621.47/..\\..\\621.47-desktop-x.exe']) ok(!NV_URL.test(u), 'not NVIDIA: ' + u);
ok(AMD_URL.exec('<a href="https://drivers.amd.com/drivers/installer/26.20/whql/amd-software-adrenalin-edition-26.12.1-minimalsetup-261214_web.exe">')[2] === '26.12.1', 'AMD link');
ok(new Date(amdDate('amd-software-adrenalin-edition-26.12.1-minimalsetup-261214_web.exe')).toISOString().startsWith('2026-12-14') && amdDate('x.exe') === 0, 'age of an AMD driver');
ok(!AMD_URL.test('https://drivers.amd.com.evil.example/drivers/installer/26.20/whql/amd-software-adrenalin-edition-26.12.1-minimalsetup-261214_web.exe'), 'not AMD');
ok(SIGNER.nvidia.test('CN=NVIDIA Corporation, O=NVIDIA Corporation') && SIGNER.amd.test('CN="Advanced Micro Devices, Inc.", O=x'), 'signers');
ok(!SIGNER.nvidia.test('CN=Evil, O=NVIDIA Corporation') && !SIGNER.amd.test(''), 'not the signers');

// Downloads: whole file or nothing.
(async () => {
  const { save } = require('../src/download');
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'crimson-dl-')), file = path.join(dir, 'a.exe');
  const res = (len) => ({ headers: new Map([['content-length', len]]), body: (async function* () { yield Buffer.from('ab'); yield Buffer.from('c'); })() });
  const d = await save(res('3'), file, 0, () => {});
  ok(d.sha256 === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' && !fs.existsSync(file), 'hash first, name later');
  ok(d.finish() === file && fs.readFileSync(file, 'utf8') === 'abc', 'finished file');
  await assert.rejects(save(res('9'), file + '2', 0, () => {}), /stopped early/); n++;
  ok(fs.readdirSync(dir).length === 1, 'a broken download leaves nothing behind');
  let warned = null; process.on('warning', (w) => { warned = w; });
  const big = { headers: new Map(), body: (async function* () { for (let i = 0; i < 60; i++) yield Buffer.alloc(200000); })() };
  (await save(big, file + '3', 0, () => {})).drop();
  await new Promise((r) => setTimeout(r, 20));
  ok(!warned, 'a slow disk does not pile up listeners: ' + warned);
  fs.rmSync(dir, { recursive: true });
  console.log('ok', n, 'checks');
})().catch((e) => { console.error(e); process.exit(1); });
