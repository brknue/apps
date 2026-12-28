// Arachne server: this PC's own window on port 8817, and a password-protected entrance for the web on port 8819.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import { claim, prefer, rest, wake } from './model.mjs';
import { makePdf } from './pdf.mjs';
import { keepTunnel, stopTunnel, webHost } from './remote.mjs';
import { place, research } from './research.mjs';

const PORT = 8817, WEB = 8819, SITE = 'https://brknue.github.io';
const SETTINGS = path.join(process.env.ARACHNE_DATA || path.join(process.env.LOCALAPPDATA, 'Arachne'), 'settings.json');
const settings = fs.existsSync(SETTINGS) ? JSON.parse(fs.readFileSync(SETTINGS, 'utf8')) : {};
const hash = (password, salt) => promisify(scrypt)(password, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 2 ** 26 });

if (process.argv.includes('--set-password')) { // reads the password from standard input; only its hash is stored
  let p = ''; for await (const c of process.stdin) p += c;
  p = p.replace(/\r?\n$/, ''); if (p.length < 8) { console.error('Use at least 8 characters.'); process.exit(1); }
  const salt = randomBytes(16).toString('hex');
  fs.mkdirSync(path.dirname(SETTINGS), { recursive: true });
  fs.writeFileSync(SETTINGS, JSON.stringify({ ...settings, salt, hash: (await hash(p, salt)).toString('hex') }, null, 1));
  console.log('Password saved. Restart Arachne to use it.'); process.exit();
}

const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const PAGE = read('./index.html'), WEB_PAGE = PAGE.replace('<body>', '<body data-web>'), LOGIN = read('./login.html'), WORKER = read('./sw.js');
const openWindow = () => { if (!process.argv.includes('--no-open')) spawn('cmd', ['/c', 'start', '', 'msedge', `--app=http://127.0.0.1:${PORT}`], { stdio: 'ignore', windowsHide: true }); };

// ---------- jobs: a search keeps running and keeps its results, so a phone can lose the connection and pick it up again ----------
const jobs = new Map();
let lastSeen = Date.now();
const running = () => [...jobs.values()].filter((j) => !j.done).length;

function begin(input) {
  const id = randomUUID(), job = { events: [], done: false, waiting: new Set(), stop: new AbortController() };
  const ring = () => { for (const go of job.waiting) go(); job.waiting.clear(); };
  const emit = (event, data) => { if (!job.stop.signal.aborted) { job.events.push([event, data]); ring(); } };
  jobs.set(id, job);
  claim(!input.photo && input.depth > 0, !!input.photo?.image).then((done) => (input.photo ? place : research)(input, emit, job.stop.signal).finally(done)).then((report) => { job.report = report; })
    .catch((e) => emit('fail', { message: e.name === 'TimeoutError' ? 'That took too long. Try again.' : e.message }))
    .finally(() => { job.done = true; lastSeen = Math.max(lastSeen, Date.now() - 60000); ring(); setTimeout(() => jobs.delete(id), 3600000).unref(); }); // an hour, so a PDF can still be made later
  return id;
}
async function events(job, from) { // waits up to 20 seconds for something new, then collects 30 ms worth of it
  if (job.events.length <= from && !job.done) { await Promise.race([new Promise((go) => job.waiting.add(go)), sleep(20000)]); if (!job.done) await sleep(30); }
  return { events: job.events.slice(from), next: job.events.length, done: job.done };
}

// ---------- password ----------
const sessions = new Map(), attempts = []; // attempts: { ip, at } of wrong passwords
const sha = (s) => createHash('sha256').update(s).digest('hex');
const signedIn = (req) => { const t = /(?:^|;\s*)__Host-arachne=([\w-]+)/.exec(req.headers.cookie || '')?.[1]; return !!t && sessions.get(sha(t)) > Date.now(); };

async function signIn(req, password) {
  const now = Date.now(), ip = req.headers['cf-connecting-ip'] || 'local';
  while (attempts.length && now - attempts[0].at > 3600000) attempts.shift();
  // 5 wrong tries per address in 15 minutes and 30 an hour from everyone together, so guessing the password would take years.
  if (attempts.filter((a) => a.ip === ip && now - a.at < 900000).length >= 5 || attempts.length >= 30) return { status: 429, message: 'Too many wrong passwords. Wait 15 minutes, then try again.' };
  const attempt = { ip, at: now }; attempts.push(attempt); // counted before checking, so parallel guesses do not slip through
  if (!timingSafeEqual(await hash(password, settings.salt), Buffer.from(settings.hash, 'hex'))) return { status: 401, message: 'That password is wrong. Try again.' };
  attempts.splice(attempts.indexOf(attempt), 1);
  const token = randomBytes(32).toString('base64url');
  for (const [k, until] of sessions) if (until < now) sessions.delete(k);
  sessions.set(sha(token), now + 30 * 86400000);
  return { cookie: `__Host-arachne=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${30 * 86400}` };
}

// ---------- web server ----------
async function body(req, limit) {
  const chunks = []; let n = 0;
  for await (const c of req) { if ((n += c.length) > limit) throw Object.assign(new Error('That photo is too large.'), { status: 413 }); chunks.push(c); }
  return Buffer.concat(chunks).toString();
}

async function handle(req, res, web) {
  const { host, origin } = req.headers, url = new URL(req.url, 'http://x'), route = `${req.method} ${url.pathname}`, site = req.headers['sec-fetch-site'];
  const send = (status, content = '', headers = {}) => res.writeHead(status, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', ...headers }).end(content);
  const json = (value, status = 200) => send(status, JSON.stringify(value), { 'Content-Type': 'application/json' });
  const page = (html, status = 200, script = '') => send(status, html, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; ${script}form-action 'self'; base-uri 'none'; frame-ancestors 'none'` });

  if (web ? host !== webHost() && host !== `127.0.0.1:${WEB}` : host !== `127.0.0.1:${PORT}`) return send(403);
  if (web && route === 'GET /up') return send(200, '{"ok":true}', { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': SITE }); // the website asks whether this PC is awake
  // Only Arachne's own page may use the server. Another site may at most link to the start page on the web entrance.
  if (site && site !== 'same-origin' && !(route === 'GET /' && (web || site === 'none'))) return send(403);
  if (req.method === 'POST' ? !origin || new URL(origin).host !== host : req.method !== 'GET') return send(403);

  if (web && route === 'POST /login') {
    const r = await signIn(req, new URLSearchParams(await body(req, 4096)).get('password') || '');
    return r.cookie ? send(303, '', { Location: '/', 'Set-Cookie': r.cookie }) : page(LOGIN.replace('<!--message-->', r.message), r.status);
  }
  if (web && !signedIn(req)) return route === 'GET /' ? page(LOGIN) : json({ error: 'signed out' }, 401);
  lastSeen = Date.now();

  if (route === 'GET /') return page(web ? WEB_PAGE : PAGE, 200, "script-src 'unsafe-inline'; connect-src 'self'; worker-src 'self'; img-src blob: data:; ");
  if (web && route === 'GET /sw.js') return send(200, WORKER, { 'Content-Type': 'text/javascript' });
  if (route === 'POST /alive') { const level = await body(req, 10); return json(await Promise.race([(level ? prefer(level !== '0') : wake()).then(() => ({ ready: true }), (e) => ({ error: e.message })), sleep(20000, {})])); } // the page names the level when it changes, so the right model is loaded before the question is typed
  if (route === 'POST /bye') { jobs.get(await body(req, 100))?.stop.abort(); lastSeen = Date.now() - 75000; return send(204); } // window closed: free the GPU soon
  if (route === 'POST /stop') { jobs.get(await body(req, 100))?.stop.abort(); return send(204); }
  if (web && route === 'POST /logout') { sessions.clear(); return send(303, '', { Location: '/', 'Set-Cookie': '__Host-arachne=; Path=/; Secure; HttpOnly; Max-Age=0' }); } // signs out every device
  if (route === 'GET /events') { const job = jobs.get(url.searchParams.get('id')); return job ? json(await events(job, Math.max(0, +url.searchParams.get('from') || 0))) : json({ error: 'gone' }, 404); }
  if (route === 'GET /pdf') {
    const job = jobs.get(url.searchParams.get('id')); if (!job?.report) return json({ error: 'That search is no longer available. Search again to get a PDF.' }, 404);
    job.pdf ??= makePdf(job.report).catch((e) => { job.pdf = undefined; throw e; });
    return job.pdf.then((pdf) => send(200, pdf, { 'Content-Type': 'application/pdf' }), (e) => json({ error: e.message }, 500));
  }
  if (route === 'POST /research') {
    const q = JSON.parse(await body(req, 6e6)), question = String(q.question || '').trim().slice(0, 1000), { image, exif } = q.photo || {};
    if (image !== undefined && !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(image)) return json({ error: 'That is not a photo Arachne can read.' }, 400);
    if (!question && !image && !exif) return json({ error: 'Type a question or add a photo first.' }, 400);
    if (running() >= 3) return json({ error: 'Three searches are already running. Wait for one to finish.' }, 429);
    const level = (v, top) => Math.min(top, Math.max(0, Math.trunc(+v) || 0)), { previous: p } = q;
    const previous = p && { question: String(p.question || '').slice(0, 1000), answer: String(p.answer || '').slice(0, 1500) };
    return json({ id: begin({ question, depth: level(q.depth, 2), length: level(q.length ?? 2, 5), previous, photo: q.photo && { image, exif: typeof exif === 'string' ? exif : '' } }) });
  }
  send(404);
}
const serve = (port, web) => http.createServer((req, res) => handle(req, res, web).catch((e) => { if (!res.headersSent) res.writeHead(e.status || 400, { 'Content-Type': 'application/json', Connection: 'close' }).end(JSON.stringify({ error: e.status ? e.message : 'Bad request' })); else res.end(); })).listen(port, '127.0.0.1');

const local = serve(PORT, false);
local.once('error', (e) => { if (e.code !== 'EADDRINUSE') throw e; openWindow(); setTimeout(() => process.exit(), 500); }); // already running: just show it
local.once('listening', () => {
  process.on('exit', () => { rest(); stopTunnel(); });
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit());
  if (settings.hash) { serve(WEB, true); if (!process.argv.includes('--no-tunnel')) keepTunnel(WEB, settings.gist); }
  openWindow();
  // Nobody there for 90 seconds: give the GPU back. Without web access there is nothing left to do, so stop completely.
  setInterval(() => { if (!running() && Date.now() - lastSeen > 90000) { rest(); if (!settings.hash) process.exit(); } }, 5000);
});
