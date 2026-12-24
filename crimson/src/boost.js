'use strict';
// "Optimize this PC": the user picks one or two uses, scan() reads the PC and makes a plan,
// apply() does the ticked items, undo() puts every setting back. The work is in
// optimizer/CRB-Boost.ps1; the page only ever sends use names and ids from the last plan.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const gpu = require('./gpudriver');

const SCRIPT = path.join(__dirname, '..', 'optimizer', 'CRB-Boost.ps1');
const GENRES = ['gaming', 'work', 'create', 'code'];
const CLEAN = [
  { id: 'temp', label: 'Temporary files older than one day', on: true },
  { id: 'thumbs', label: 'Thumbnail cache (Windows rebuilds it)', on: true },
  { id: 'dns', label: 'DNS cache', on: true },
  { id: 'recycle', label: 'Empty the recycle bin (cannot be undone)', on: false },
  { id: 'cleanmgr', label: 'Open Windows Disk Cleanup', on: false },
];
let last = null; // { genres, items: Map(id -> item), driver }
let busy = false;

function validGenres(g) {
  const picked = GENRES.filter((x) => Array.isArray(g) && g.includes(x));
  if (!picked.length || picked.length > 2) throw new Error('Pick one or two');
  return picked;
}
function validItems(ids) {
  if (!last) throw new Error('Check this PC first');
  const picked = [...last.items.values()].filter((i) => !i.done && Array.isArray(ids) && ids.includes(i.id));
  if (!picked.length) throw new Error('Tick at least one thing');
  return picked;
}

const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const encode = (s) => Buffer.from(s, 'utf16le').toString('base64');
const files = (userData) => {
  const dir = path.join(userData, 'optimizer');
  fs.mkdirSync(dir, { recursive: true });
  return { script: path.join(dir, 'CRB-Boost.ps1'), user: path.join(dir, 'undo-user.json'), admin: path.join(dir, 'undo-admin.json') };
};
const hasUndo = (userData) => { const f = files(userData); return fs.existsSync(f.user) || fs.existsSync(f.admin); };

// The script is loaded from a file but only runs if it still has the hash of the one in the app, so
// nothing can swap it between the click and the admin prompt.
function command(file, args) {
  const code = fs.readFileSync(SCRIPT);
  fs.writeFileSync(file, code);
  const hash = crypto.createHash('sha256').update(code).digest('hex').toUpperCase();
  return `$b = [IO.File]::ReadAllBytes(${q(file)})\n` +
    `if ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($b)).Replace('-', '') -ne '${hash}') { exit 5 }\n` +
    `& ([scriptblock]::Create([Text.Encoding]::ASCII.GetString($b))) ${Object.entries(args).map(([k, v]) => '-' + k + ' ' + q(v)).join(' ')}`;
}
function powershell(script, timeout) {
  return new Promise((resolve, reject) => execFile('powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encode(script)],
    { windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024 },
    (err, out, stderr) => (err ? reject(Object.assign(new Error(String(stderr || err.message).trim().split(/\r?\n/)[0] || 'Failed'), { code: err.code })) : resolve(String(out)))));
}
const readJson = async (script, timeout) => JSON.parse(await powershell(script, timeout));

async function scan(genres, userData, fetchFn) {
  genres = validGenres(genres);
  if (process.platform !== 'win32') throw new Error('This works in the Windows app only');
  const f = files(userData);
  const run = (Action) => command(f.script, { Action, Genres: genres.join(',') });
  const [pc, found] = await Promise.all([
    readJson(run('scan'), 120000).then(async (r) => ({ ...r, driver: await gpu.find(fetchFn, r.specs, genres).catch(() => 'error') })),
    readJson(run('drivers'), 240000).catch(() => ({ updates: [], broken: [], error: 'Windows Update did not answer' })),
  ]);
  const items = [], tips = [...pc.tips];
  const d = pc.driver && pc.driver !== 'error' ? pc.driver : null;
  if (d) {
    const old = !d.current || gpu.newer(d.latest, d.current);
    items.push({ id: 'gpudriver', group: 'Drivers', label: old ? `${d.kind} ${d.latest}` : `${d.kind} is the newest (${d.current})`,
      why: `you have ${d.current || 'another driver'}; downloads ${d.size ? d.size + ' ' : ''}from ${d.vendor === 'amd' ? 'AMD' : 'NVIDIA'}, then its installer opens`, done: !old, on: true, admin: false });
  } else if (pc.driver === 'error') tips.push('The graphics driver could not be checked: its maker did not answer. Try again later.');
  if (found.error) tips.push(found.error + ', so other drivers were not checked. Try again later.');
  else {
    const n = found.updates.length;
    items.push({ id: 'windrivers', group: 'Drivers', label: n ? `${n} missing or newer driver${n > 1 ? 's' : ''} from Windows Update` : 'No driver is missing',
      why: found.updates.map((u) => u.title).join(', '), done: !n, on: true, admin: true });
    if (n) items.unshift({ id: 'restore', group: 'Drivers', label: 'Make a restore point first', why: 'the way back if a driver makes trouble', done: false, on: true, admin: true });
  }
  for (const b of found.broken) tips.push(`${b.name} does not work (error ${b.code}). If the drivers above do not fix it, get its driver from the maker of the PC or board.`);
  items.push(...pc.plan, ...CLEAN.map((c) => ({ ...c, group: 'Clean up', why: '', done: false, admin: false })));
  last = { genres, driver: d, items: new Map(items.map((i) => [i.id, i])) };
  return { specs: pc.specs, items, tips, undo: hasUndo(userData) };
}

// Runs the script and passes on each line of its log as it is written (an admin process has no output we can read).
async function logged(args, admin, userData, say) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crimson-boost-'));
  const log = path.join(dir, 'log.txt');
  let sent = 0;
  const forward = (end) => {
    let t; try { t = fs.readFileSync(log, 'utf8'); } catch { return; }
    const lines = t.split(/\r?\n/); if (!end) lines.pop();
    for (; sent < lines.length; sent++) if (lines[sent]) say(lines[sent]);
  };
  const timer = setInterval(() => forward(false), 400);
  try {
    const cmd = command(files(userData).script, { ...args, Log: log });
    await powershell(!admin ? cmd :
      `try { $p = Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', '${encode(cmd)}' } catch { exit 77 }\nexit $p.ExitCode`, 2 * 3600000);
    return true;
  } catch (e) {
    if (e.code === 77) say('SKIP  You said no to the admin prompt, so the PC-wide settings stay as they are');
    else say('FAIL  ' + (admin ? 'admin part: ' : '') + e.message);
    return false;
  } finally { clearInterval(timer); forward(true); fs.rmSync(dir, { recursive: true, force: true }); }
}

async function once(fn) {
  if (busy) throw new Error('Still working on the last one');
  busy = true;
  try { return await fn(); } finally { busy = false; }
}

function apply(ids, ctx) {
  const picked = validItems(ids);
  return once(async () => {
    const { userData, fetchFn, downloads, shell, clean, say } = ctx;
    const f = files(userData), Genres = last.genres.join(','), driver = last.driver;
    const has = (id) => picked.some((i) => i.id === id);
    const script = picked.filter((i) => i.id !== 'gpudriver' && !CLEAN.some((c) => c.id === i.id));
    for (const admin of [true, false]) {
      const mine = script.filter((i) => !!i.admin === admin).map((i) => i.id);
      if (!mine.length) continue;
      if (admin) say('Windows asks for admin rights once...');
      await logged({ Action: 'apply', Genres, Items: mine.join(','), State: admin ? f.admin : f.user }, admin, userData, say);
    }
    const tidy = CLEAN.filter((c) => has(c.id)).map((c) => c.id);
    if (tidy.length) for (const l of await clean(tidy)) say('OK    ' + l);
    if (has('gpudriver')) {
      try {
        const file = await gpu.download(fetchFn, driver, downloads, (p) => say({ received: p.received, total: p.total }));
        const err = await shell.openPath(file);
        if (err) throw new Error(err);
        say(`OK    ${driver.kind} ${driver.latest} downloaded and its signature checked. The installer is open: follow it to finish`);
      } catch (e) { say('FAIL  graphics driver: ' + e.message); }
    }
    last = null; // the PC changed: a new check makes a new plan
    return { undo: hasUndo(userData) };
  });
}

function undo({ userData, say }) {
  return once(async () => {
    const f = files(userData);
    if (!hasUndo(userData)) throw new Error('Nothing to undo');
    if (fs.existsSync(f.admin)) { say('Windows asks for admin rights once...'); await logged({ Action: 'undo', State: f.admin }, true, userData, say); }
    if (fs.existsSync(f.user)) await logged({ Action: 'undo', State: f.user }, false, userData, say);
    last = null;
    return { undo: hasUndo(userData) };
  });
}

module.exports = { scan, apply, undo, hasUndo, _test: { validGenres, validItems, command, GENRES, CLEAN, setLast: (l) => { last = l; } } };
