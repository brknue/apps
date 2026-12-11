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

console.log('ok', n, 'checks');
