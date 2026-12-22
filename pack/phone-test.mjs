// node phone-test.mjs <apk> <folder for screenshots>
// Uses the Live News APK on the connected Android device the way a person would: open it, read,
// change tab, open an article, come back, lose the connection, get it back, leave.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const [apk, shots] = process.argv.slice(2), APP = 'com.brknue.news';
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1e8 });
const sh = (cmd) => adb('shell', cmd);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(shots, { recursive: true });
const shot = (name) => writeFileSync(`${shots}/${name}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }));

// what the screen says: every labelled element with its middle and its top edge
function screen() {
  try { sh('uiautomator dump /sdcard/ui.xml'); } catch { return []; } // refuses while the page is still moving
  const attr = (node, name) => node.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? '';
  return [...sh('cat /sdcard/ui.xml').matchAll(/<node [^>]*>/g)].map(([node]) => {
    const [l, t, r, b] = attr(node, 'bounds').match(/\d+/g).map(Number);
    return { text: attr(node, 'text') || attr(node, 'content-desc'), x: (l + r) >> 1, y: (t + b) >> 1, top: t };
  }).filter((e) => e.text);
}
const front = () => sh('dumpsys activity activities').match(/ResumedActivity[=:].*? ([\w.]+)\//)?.[1];
async function until(what, test, seconds = 90) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(1000)) {
    const found = test();
    if (found) { console.log('ok:', what); return found; }
  }
  shot('failed');
  console.log(front(), screen().map((e) => e.text).join('\n'));
  console.log(sh('logcat -d -s Capacitor:V chromium:V cr_NetworkChangeNotifier:V ConnectivityService:I | tail -60'));
  throw new Error('Never happened: ' + what);
}
const has = (re) => () => screen().find((e) => re.test(e.text));
const tap = (e) => sh(`input tap ${e.x} ${e.y}`);
const back = () => sh('input keyevent BACK');
const online = (on) => sh(`cmd connectivity airplane-mode ${on ? 'disable' : 'enable'}`);
const start = () => sh(`am start -W -n ${APP}/.MainActivity`);
const TIME = /^\d+\/\d+\/\d{4}, /; // stands in front of each headline

adb('install', '-r', apk);
start();
await until('the page opens', has(/^Live news$/));
await until('headlines arrive', () => screen().filter((e) => TIME.test(e.text)).length > 2);
await sleep(3000);
shot('1-open');
const bar = Number(sh('dumpsys window').match(/statusBars frame=\[0,0\]\[\d+,(\d+)\]/)?.[1]);
assert(bar > 0 && screen()[0].top >= bar, `the page must start below the ${bar}px status bar`);

tap(await until('there are tabs', has(/^Most covered$/)));
await sleep(2000);
shot('2-tab');
back();
await sleep(2000);
assert.equal(front(), APP, 'back after a tab stays in the app');

const rows = screen(), headline = rows[rows.findIndex((e) => TIME.test(e.text)) + 1];
tap(headline);
await until('an article opens outside the app: ' + headline.text, () => front() !== APP && front());
await sleep(3000);
shot('3-article');
start();
await until('the headlines are still there', has(/^Live news$/));

online(false);
sh(`pm clear ${APP}`); // a first start: otherwise it may show the last headlines it stored
start();
await until('first start offline: it says so', has(/^No connection$/));
shot('4-offline');
back();
await until('offline: back leaves the app', () => front() !== APP, 20);
start();
online(true);
await until('back online: it loads by itself', has(/^Live news$/));
shot('5-back-online');
await until('back leaves the app in the end', () => { back(); return front() !== APP; }, 20);
console.log('Phone test passed');
