'use strict';
// "Optimize this PC": the user picks one or two uses (and the monitor, if they like), scan() reads the PC and makes a plan,
// apply() does the ticked items, undo() puts every setting back. The work is in
// optimizer/CRB-Boost.ps1; the page only ever sends use names and ids from the last plan.
// Nothing PC-wide happens without a restore point first, and no driver without one that really exists.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const gpu = require('./gpudriver');

const SCRIPT = path.join(__dirname, '..', 'optimizer', 'CRB-Boost.ps1');
const GENRES = ['gaming', 'work', 'create', 'code', 'monitor'];
const GROUPS = ['Drivers', 'Monitor', 'Graphics', 'Windows', 'Starts with Windows (tick = switch off)', 'Clean up'];
const DAY = 86400000;
const CLEAN = [
  { id: 'temp', label: 'Temporary files older than one day', on: true },
  { id: 'thumbs', label: 'Thumbnail cache (Windows rebuilds it)', on: true },
  { id: 'dns', label: 'DNS cache', on: true },
  { id: 'recycle', label: 'Empty the recycle bin (cannot be undone)', on: false },
  { id: 'cleanmgr', label: 'Open Windows Disk Cleanup', on: false },
];
let last = null; // { genres, items: Map(id -> item), driver, broken }
let busy = false;

function validGenres(g) {
  const picked = GENRES.filter((x) => Array.isArray(g) && g.includes(x));
  if (!picked.length || picked.filter((x) => x !== 'monitor').length > 2) throw new Error('Pick one or two');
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
  return { script: path.join(dir, 'CRB-Boost.ps1'), user: path.join(dir, 'undo-user.json'), admin: path.join(dir, 'undo-admin.json'), last: path.join(dir, 'last.json') };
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
  const env = { ...process.env };
  delete env.PSModulePath; // started from PowerShell 7 it points at modules Windows PowerShell cannot load
  return new Promise((resolve, reject) => execFile('powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encode(script)],
    { windowsHide: true, timeout, env, maxBuffer: 8 * 1024 * 1024 },
    (err, out, stderr) => (err ? reject(Object.assign(new Error(reason(err, String(stderr))), { code: err.code })) : resolve(String(out)))));
}
// PowerShell wraps its errors in XML, and Node's own message holds the whole encoded script. People get one plain sentence.
function reason(err, stderr) {
  const xml = stderr.includes('#< CLIXML');
  const text = xml ? [...stderr.matchAll(/<S S="Error">([\s\S]*?)<\/S>/g)].map((m) => m[1]).join('')
    .replace(/_x([0-9A-F]{4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&') : stderr;
  const line = text.split(/\r?\n/).map((l) => l.trim()).find(Boolean);
  if (line) return line;
  if (err.killed) return 'Windows took too long to answer. Try again.';
  if (err.code === 5) return 'Another program changed Crimson\'s script, so it was not started. Check your antivirus.';
  if (err.code === 'ENOENT') return 'Windows PowerShell was not found on this PC.';
  return 'Windows PowerShell stopped without a reason (' + err.code + '). An antivirus can cause this.';
}
async function readJson(script, timeout) {
  const out = await powershell(script, timeout);
  try { return JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)); } catch { throw new Error('Windows PowerShell gave no usable answer. Try again.'); }
}

async function scan(genres, userData, fetchFn) {
  genres = validGenres(genres);
  if (process.platform !== 'win32') throw new Error('This works in the Windows app only');
  const f = files(userData);
  const run = (Action) => command(f.script, { Action, Genres: genres.join(',') });
  const full = genres.some((g) => g !== 'monitor'); // Monitor alone leaves drivers and files as they are
  const [pc, found] = await Promise.all([
    readJson(run('scan'), 120000).then(async (r) => ({ ...r, driver: full ? await gpu.find(fetchFn, r.specs, genres).catch(() => 'error') : null })),
    !full ? { updates: [], broken: null } : readJson(run('drivers'), 240000).catch(() => ({ updates: [], broken: null, error: 'Windows Update did not answer' })),
  ]);
  const items = [], tips = [...pc.tips, ...(pc.unread || []).map((u) => 'Could not be read here, so it was left out: ' + u)], free = !pc.specs.blocked.length;
  const d = pc.driver && pc.driver !== 'error' ? pc.driver : null;
  if (d) {
    const old = !d.current || gpu.newer(d.latest, d.current), days = Math.max(0, Math.floor((Date.now() - d.released) / DAY));
    // a brand-new driver can have bugs nobody found yet, and AMD laptops often need the one from the laptop's maker
    const wait = days < 7 ? `; only ${days} days old, better wait a week` : d.vendor === 'amd' && pc.specs.laptop ? '; on a laptop its maker\'s own driver is the safer one' : '';
    items.push({ id: 'gpudriver', group: 'Drivers', label: old ? `${d.kind} ${d.latest}` : `${d.kind} is the newest (${d.current})`,
      why: `you have ${d.current || 'another driver'}; downloads ${d.size ? d.size + ' ' : ''}from ${d.vendor === 'amd' ? 'AMD' : 'NVIDIA'}, then its installer opens${wait}`, done: !old, on: free && !wait, admin: true });
  } else if (pc.driver === 'error') tips.push('The graphics driver could not be checked: its maker did not answer. Try again later.');
  if (!full) return finish();
  if (found.error) tips.push(found.error + ', so other drivers were not checked. Try again later.');
  else {
    const kind = (k) => found.updates.filter((u) => u.kind === k), titles = (l) => l.map((u) => u.title).join(', ');
    const need = kind('missing'), more = kind('newer'), n = need.length;
    items.push({ id: 'windrivers', group: 'Drivers', label: n ? `${n} missing driver${n > 1 ? 's' : ''} from Windows Update` : 'No driver is missing', why: titles(need), done: !n, on: free, admin: true });
    if (more.length) items.push({ id: 'windrivers-new', group: 'Drivers', label: `${more.length} newer driver${more.length > 1 ? 's' : ''} for parts that already work`, why: titles(more) + '. Only worth it if one of them makes trouble', done: false, on: false, admin: true });
  }
  for (const b of found.broken || []) tips.push(`${b.name} does not work (error ${b.code}). If the drivers above do not fix it, get its driver from the maker of the PC or board.`);
  items.push(...pc.plan, ...CLEAN.map((c) => ({ ...c, group: 'Clean up', why: '', done: false, admin: false })));
  return finish();

  function finish() {
    if (!full) items.push(...pc.plan);
    items.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group));
    last = { genres, driver: d, broken: found.broken && found.broken.map((b) => b.name), items: new Map(items.map((i) => [i.id, i])) };
    return { specs: pc.specs, items, tips, undo: hasUndo(userData) };
  }
}

// After an optimization: is the PC worse than before? null when there is nothing recent to look at.
const readLast = (userData) => { try { const l = JSON.parse(fs.readFileSync(files(userData).last, 'utf8')); return Date.now() - Date.parse(l.at) < 30 * DAY ? l : null; } catch { return null; } };
const verdict = (l, h) => { const broken = l.broken ? h.broken.filter((n) => !l.broken.includes(n)) : []; return { at: l.at, restore: !!l.restore, crashes: h.since, before: h.before, broken, worse: broken.length > 0 || h.since > h.before }; };
async function health(userData) {
  const l = readLast(userData);
  return l && verdict(l, await readJson(command(files(userData).script, { Action: 'health', Since: l.at }), 60000));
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
    // written before anything changes, so it is there even if the PC goes down halfway; one with a restore point stays until the next one
    const note = { at: new Date().toISOString(), broken: last.broken, restore: false };
    const keep = () => fs.writeFileSync(f.last, JSON.stringify(note));
    if (!(readLast(userData) || {}).restore) keep();
    const script = picked.filter((i) => i.id !== 'gpudriver' && !CLEAN.some((c) => c.id === i.id));
    const watch = (l) => { if (/^OK    Restore point made/.test(l)) { note.restore = true; keep(); } say(l); };
    for (const admin of [true, false]) {
      const mine = script.filter((i) => !!i.admin === admin).map((i) => i.id);
      if (admin && (mine.length || has('gpudriver'))) mine.unshift('restore');
      if (!mine.length) continue;
      if (admin) say('Windows asks for admin rights once...');
      await logged({ Action: 'apply', Genres, Items: mine.join(','), State: admin ? f.admin : f.user }, admin, userData, watch);
    }
    const tidy = CLEAN.filter((c) => has(c.id)).map((c) => c.id);
    if (tidy.length) for (const l of await clean(tidy)) say('OK    ' + l);
    if (has('gpudriver') && !note.restore) say('SKIP  The graphics driver was left alone: there is no restore point to go back to');
    else if (has('gpudriver')) {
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

module.exports = { scan, apply, undo, hasUndo, health, isBusy: () => busy, _test: { reason, powershell, validGenres, validItems, verdict, command, GENRES, GROUPS, CLEAN, setLast: (l) => { last = l; }, readLast } };
