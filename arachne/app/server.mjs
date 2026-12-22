// Arachne server: this PC's own window on port 8817, and a password-protected entrance for the web on port 8819.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import { asPrompt, check, gather } from './engine.mjs';
import { ask, rest, wake } from './model.mjs';
import { label, locate, readExif } from './photo.mjs';
import { keepTunnel, stopTunnel, webHost } from './remote.mjs';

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
const PAGE = read('./index.html'), WEB_PAGE = PAGE.replace('<body>', '<body data-web>'), LOGIN = read('./login.html');
const openWindow = () => { if (!process.argv.includes('--no-open')) spawn('cmd', ['/c', 'start', '', 'msedge', `--app=http://127.0.0.1:${PORT}`], { stdio: 'ignore', windowsHide: true }); };

// ---------- research ----------
const text = (maxLength) => ({ type: 'string', maxLength });
const list = (maxItems, items, minItems = 0) => ({ type: 'array', minItems, maxItems, items });
const obj = (properties) => ({ type: 'object', required: Object.keys(properties), properties });
const QUERIES = obj({ queries: list(4, text(90)) });
const OUTLINE = obj({ sections: list(6, obj({ title: text(60), ask: text(140), queries: list(2, text(80), 1) }), 3) });
const GAPS = obj({ gaps: list(4, obj({ ask: text(140), queries: list(2, text(80), 1) })) });
const CITE = 'Put a citation such as [1] right after every fact. Use only the sources.';
const today = () => `Today is ${new Date().toDateString()}.`;
const bare = (sources) => sources.map(({ text: _, ...s }) => s);

async function research({ question, depth }, emit, signal) {
  const t0 = performance.now(), seconds = () => (performance.now() - t0) / 1000;
  const json = async (prompt, max, schema) => { try { return JSON.parse(await ask(`${today()}\nQuestion: ${question}\n\n${prompt}`, { max, schema, signal })); } catch (e) { signal.throwIfAborted(); await wake(); return {}; } }; // a garbled plan is skipped, a dead model is reported
  let sections = [];
  const plan = async (sources) => {
    if (depth < 2) return (await json(sources
      ? `Sources found so far:\n${asPrompt(sources)}\n\nWhat important part of the question is still unanswered, uncertain or contradicted? Write up to 4 short web search queries that would settle it. Return an empty list if nothing is missing.`
      : 'Write 3 short web search queries (3 to 7 words each) that together cover this question from different angles. Use English for at least one.', 160, QUERIES)).queries || [];
    if (!sources) return sections = (await json('Plan a research report that answers this question completely. Write 4 to 6 sections that do not overlap, each about a different part of the question. title: a short heading in the language of the question. ask: the exact question the section answers. queries: 2 short web search queries for it, one of them in English.', 900, OUTLINE)).sections || [];
    return (await json(`The report has these sections:\n${sections.map((s) => `- ${s.ask}`).join('\n')}\n\nBest sources so far:\n${asPrompt(sources)}\n\nWhich facts are still missing, uncertain or contradicted? For each gap write what to find out and 2 short web search queries that were not obvious before: names, numbers, original documents, other languages. Return an empty list if nothing is missing.`, 500, GAPS)).gaps || [];
  };
  const web = await gather(question, { plan, emit, signal, depth }), { found, read: opened, thin } = web, searchSeconds = seconds();
  const finish = (answer, flags = []) => emit('done', { answer, flags, thin, found, read: opened, seconds: seconds(), searchSeconds });
  if (!web.sources.length) { emit('sources', { sources: [] }); return finish('No public source answered this. Try other words, or add a name, place or date.'); }

  if (depth < 2) {
    emit('sources', { sources: bare(web.sources) });
    const draft = await ask(`${today()}\n\n<sources>\n${asPrompt(web.sources)}\n</sources>\n\nQuestion: ${question}\n\n${depth ? 'Write a thorough report with short headings.' : 'Answer in at most 200 words.'} ${CITE} If they do not answer part of the question, say so. No tables, no source list at the end.`,
      { max: depth ? 1800 : 600, signal, onText: (t) => emit('text', { t }) });
    const { answer, flags } = check(draft, web.sources);
    return finish(answer, flags);
  }

  // Deepest: every section is written from its own best passages, then the direct answer from the finished sections.
  if (!sections.length) sections = [{ title: 'Findings', ask: question }];
  const all = new Map(), parts = [], flags = [];
  for (const s of sections) {
    const own = web.pick(24000, `${s.title} ${s.ask}`).map((x) => { const known = all.get(x.url); const e = { ...x, id: known?.id || all.size + 1 }; all.set(x.url, known ? { ...known, text: known.text + '\n' + x.text } : e); return e; });
    if (!own.length) continue;
    emit('sources', { sources: bare([...all.values()]) }); emit('text', { t: `\n\n## ${s.title}\n\n` });
    const draft = await ask(`${today()}\n\n<sources>\n${asPrompt(own)}\n</sources>\n\nReport question: ${question}\nYou write only the section "${s.title}", which answers: ${s.ask}\nOther sections cover: ${sections.filter((o) => o !== s).map((o) => o.title).join('; ')}. Do not repeat them.\n\nWrite 80 to 220 words in the language of the report question, with the concrete names, numbers and dates. ${CITE} If sources disagree, trust the newer or more official one and say what the other claims and when. If they do not answer it, say so in one sentence. No heading, no tables, no source list.`,
      { max: 650, signal, onText: (t) => emit('text', { t }) });
    const c = check(draft.trim().replace(/^(.*)\n+/, (line, first) => (/^#/.test(first) || first.replace(/[*:]/g, '').trim() === s.title ? '' : line)), own); flags.push(...c.flags); parts.push(`## ${s.title}\n\n${c.answer.trim()}`);
  }
  emit('step', { text: 'Writing the short answer' });
  const short = check(await ask(`${today()}\nQuestion: ${question}\n\nFacts found:\n${parts.join('\n\n')}\n\nAnswer the question directly in 2 to 5 sentences in its language, using only these facts. Keep the citation numbers such as [1] after each fact. Give the year of a figure when it is known, and use the newest figure when there are several. If part of the question stays unanswered, say which part. Do not mention a report, facts or sections.`, { max: 350, signal }), [...all.values()]);
  const answer = `${short.answer.trim()}\n\n${parts.join('\n\n')}`, cited = new Set((answer.match(/\[\d+\]/g) || []).map((c) => +c.slice(1, -1)));
  emit('sources', { sources: bare([...all.values()]).filter((s) => cited.has(s.id)) }); // of the many pages read, list the ones the report rests on
  finish(answer, [...short.flags, ...flags]);
}

async function place({ question, depth, photo }, emit, signal) {
  const t0 = performance.now();
  const r = await locate({ image: photo.image, exif: photo.exif ? readExif(Buffer.from(photo.exif, 'base64')) : {} }, question, { ask, emit, signal, depth });
  const pin = r.map && { title: r.exact ? 'The saved location on the map' : `${label(r.best)} on the map`, url: `https://www.openstreetmap.org/?mlat=${r.map.lat}&mlon=${r.map.lon}#map=${r.exact || r.best.place ? 17 : 12}/${r.map.lat}/${r.map.lon}`, via: 'OpenStreetMap', date: '' };
  const sources = [...(r.sources || [])]; if (pin) sources.push({ ...pin, id: sources.length + 1, text: '' });
  emit('sources', { sources: bare(sources) });
  const done = (answer, flags = []) => emit('done', { answer, flags, thin: r.thin, found: r.found || 0, read: r.read || 0, seconds: (performance.now() - t0) / 1000 });
  const map = pin ? ` [${sources.length}]` : '';
  if (r.exact) return done(r.answer.replace('\n', `${map}\n`));
  const head = `**${r.sure.startsWith('weak') ? 'Best guess: ' : ''}${label(r.best)}**${map}\n\nEvidence: ${r.sure}.${r.others.length ? ` Also possible: ${r.others.join('; ')}.` : ''}\n\n`;
  emit('text', { t: head });
  const draft = await ask(`${r.note}\n\n${r.sources?.length ? `<sources>\n${asPrompt(r.sources)}\n</sources>\n\n` : ''}${question ? `The user asks about the photo: ${question}\n` : ''}Explain in at most 110 words what in the photo points to ${label(r.best)}, and what speaks against it if anything does.${question ? ' Then answer the user\'s question.' : ''} ${r.sources?.length ? 'Cite a source such as [1] only for facts taken from it.' : 'There are no web sources, so use no citations.'} Do not claim more certainty than the evidence. Do not describe people. No headings.`,
    { max: 380, signal, onText: (t) => emit('text', { t }) });
  const { answer, flags } = check(draft, r.sources || []);
  done(head + answer, r.sources?.length ? flags : []);
}

// ---------- jobs: a search keeps running and keeps its results, so a phone can lose the connection and pick it up again ----------
const jobs = new Map();
let lastSeen = Date.now();
const running = () => [...jobs.values()].filter((j) => !j.done).length;

function begin(input) {
  const id = randomUUID(), job = { events: [], done: false, waiting: new Set(), stop: new AbortController() };
  const ring = () => { for (const go of job.waiting) go(); job.waiting.clear(); };
  const emit = (event, data) => { if (!job.stop.signal.aborted) { job.events.push([event, data]); ring(); } };
  jobs.set(id, job);
  (input.photo ? place : research)(input, emit, job.stop.signal)
    .catch((e) => emit('fail', { message: e.name === 'TimeoutError' ? 'That took too long. Try again.' : e.message }))
    .finally(() => { job.done = true; lastSeen = Math.max(lastSeen, Date.now() - 60000); ring(); setTimeout(() => jobs.delete(id), 900000).unref(); });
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

  if (route === 'GET /') return page(web ? WEB_PAGE : PAGE, 200, "script-src 'unsafe-inline'; connect-src 'self'; img-src blob: data:; ");
  if (route === 'POST /alive') return json(await Promise.race([wake().then(() => ({ ready: true }), (e) => ({ error: e.message })), sleep(20000, {})]));
  if (route === 'POST /bye') { jobs.get(await body(req, 100))?.stop.abort(); lastSeen = Date.now() - 75000; return send(204); } // window closed: free the GPU soon
  if (route === 'POST /stop') { jobs.get(await body(req, 100))?.stop.abort(); return send(204); }
  if (web && route === 'POST /logout') { sessions.clear(); return send(303, '', { Location: '/', 'Set-Cookie': '__Host-arachne=; Path=/; Secure; HttpOnly; Max-Age=0' }); } // signs out every device
  if (route === 'GET /events') { const job = jobs.get(url.searchParams.get('id')); return job ? json(await events(job, Math.max(0, +url.searchParams.get('from') || 0))) : json({ error: 'gone' }, 404); }
  if (route === 'POST /research') {
    const q = JSON.parse(await body(req, 6e6)), question = String(q.question || '').trim().slice(0, 1000), { image, exif } = q.photo || {};
    if (image !== undefined && !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(image)) return json({ error: 'That is not a photo Arachne can read.' }, 400);
    if (!question && !image && !exif) return json({ error: 'Type a question or add a photo first.' }, 400);
    if (running() >= 3) return json({ error: 'Three searches are already running. Wait for one to finish.' }, 429);
    return json({ id: begin({ question, depth: Math.min(2, Math.max(0, Math.trunc(+q.depth) || 0)), photo: q.photo && { image, exif: typeof exif === 'string' ? exif : '' } }) });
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
