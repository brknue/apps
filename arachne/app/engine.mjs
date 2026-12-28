// Arachne engine: searches public sources in parallel, reads pages, ranks passages, checks answers.
import dns from 'node:dns/promises';
import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

export const UA = 'Arachne/2.0 (local research app)';

// ---------- text ----------
const STOP = new Set(('a about an and any are as at be been by can could did do does for from had has have how i in into is it its me my of on or '
  + 'should tell than that the their them then there these they this to was we were what when where which who whom whose why will with would you your '
  + 'das dem den der des die ein eine einer für haben hat im ist mit sind und viele von wann warum was welche wer wie wo zu').split(' '));
const raw = (s) => (s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) || []).filter((w) => !STOP.has(w) && (w.length > 1 || /\d/.test(w)));
// shortcut: six-letter prefixes stand in for real stemming, swap in a stemmer if ranking misses word forms
// Chinese and Japanese have no spaces, so their words are cut into pairs of characters.
const PAIRS = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]{3,}$/u;
export const words = (s) => raw(s).flatMap((w) => (PAIRS.test(w) ? Array.from({ length: Math.min(w.length, 400) - 1 }, (_, i) => w.slice(i, i + 2)) : w.replace(/y/g, 'i').slice(0, 6)));
const keywords = (s) => [...new Set(raw(s))].slice(0, 12).join(' ');

const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] !== '#') return ENTITY[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
});
const strip = (s) => decode(String(s ?? '').replace(/<[^<>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

// One forward pass, so a page full of unclosed tags cannot stall the app.
function dropBlocks(html) {
  const open = /<!--|<(script|style|noscript|svg|nav|footer|header|aside|form|iframe|template)\b/gi, unclosed = new Set();
  let out = '', at = 0;
  for (let m; (m = open.exec(html));) {
    const tag = m[1]?.toLowerCase(), end = tag ? new RegExp(`</${tag}\\s*>`, 'gi') : /-->/g;
    if (unclosed.has(tag)) continue;
    end.lastIndex = open.lastIndex;
    if (!end.exec(html)) { unclosed.add(tag); continue; }
    out += html.slice(at, m.index) + ' ';
    at = open.lastIndex = end.lastIndex;
  }
  return out + html.slice(at);
}

export function htmlToText(html) {
  html = html.replace(/\sdata-mw=(?:'[^']*'|"[^"]*")/g, ''); // Wikipedia keeps page code with tags of its own in here
  const title = strip(/<title[^<>]*>([^<]*)/i.exec(html)?.[1]);
  const notes = html.lastIndexOf(' references">'), boxes = notes < 0 ? -1 : html.indexOf('<div class="navbox', notes); // the link boxes at the end of a Wikipedia article
  const from = html.search(/<(article|main)[\s>]/i), to = boxes > 0 ? boxes : Math.max(html.lastIndexOf('</article>'), html.lastIndexOf('</main>'));
  const text = decode(dropBlocks(from >= 0 && to > from ? html.slice(from, to) : html)
    .replace(/<\/?(p|div|section|h[1-6]|li|tr|table|blockquote|pre|br|hr)\b[^<>]*>/gi, '\n')
    .replace(/<[^<>]*>/g, ' '))
    .replace(/[^\S\n]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n').trim();
  return { title, text };
}

// Links worth following: the address and its visible text. Only the first 400 count, so link farms cannot flood the queue.
export function pageLinks(html, base) {
  const out = [];
  for (const [, attrs, inner] of html.matchAll(/<a\s([^<>]*)>([^<]*(?:<(?!\/a)[^<]*){0,6})/gi)) {
    const href = /href=["']?([^"'\s]+)/i.exec(attrs.slice(0, 800))?.[1];
    if (!href || /^(#|mailto:|javascript:|tel:|data:)/i.test(href)) continue;
    try { const u = new URL(decode(href), base); u.hash = ''; if (/^https?:$/.test(u.protocol)) out.push({ url: u.href, text: strip(inner).slice(0, 160) }); } catch { /* broken link */ }
    if (out.length >= 400) break;
  }
  return out;
}

// ---------- network ----------
export function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168);
  }
  return !/^[23]/.test(ip); // only global unicast IPv6 (2000::/3) is public
}

// Search results are untrusted: never let one point Arachne at your router or a local service.
// shortcut: the name is looked up again by fetch, so a site that changes its DNS answer in between gets through; pin the address with a custom dispatcher if Arachne ever sends anything private
async function assertPublic(url) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol) || u.username) throw new Error('Unsupported link');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const ips = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map((a) => a.address);
  if (!ips.length || ips.some(privateIp)) throw new Error('Private address');
}

async function api(url, signal, init = {}) {
  const r = await fetch(url, { ...init, headers: { 'User-Agent': UA, ...init.headers }, signal });
  if (!r.ok) { await r.body?.cancel(); throw new Error('HTTP ' + r.status); }
  return r;
}
export const json = async (...a) => (await api(...a)).json();

export async function readPage(url, signal) {
  for (let hop = 0, u = url; hop < 6; hop++) {
    await assertPublic(u);
    const r = await fetch(u, { redirect: 'manual', signal, headers: { 'User-Agent': UA, Accept: 'text/html,text/plain;q=0.9' } });
    const next = r.status >= 300 && r.status < 400 && r.headers.get('location');
    if (next) { await r.body?.cancel(); u = new URL(next, u).href; continue; }
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !/text|html|xml|json/i.test(type)) { await r.body?.cancel(); throw Object.assign(new Error('HTTP ' + r.status), { status: r.status, pdf: r.ok && /pdf/i.test(type) }); }
    const chunks = []; let n = 0;
    for await (const c of r.body) { chunks.push(c); if ((n += c.length) > 1.5e6) break; }
    let dec; try { dec = new TextDecoder(/charset=["']?([\w-]+)/i.exec(type)?.[1] || 'utf-8'); } catch { dec = new TextDecoder(); }
    const body = dec.decode(Buffer.concat(chunks));
    return /html|xml/i.test(type) ? { ...htmlToText(body), links: pageLinks(body, u) } : { title: '', text: body, links: [] };
  }
  throw new Error('Too many redirects');
}

// ---------- search sources: each returns [{ title, url, text, date?, full? }]; full means no page read is needed ----------
const unmark = (s) => decode(s.replace(/!?\[([^\[\]]*)\]\([^()\s]*\)/g, '$1').replace(/<[^<>]*>|\*\*|__|^[ \t]*(?:#+|\* \* \*)[ \t]*/gm, '').replace(/(?<!\w)_([^_\s]+)_(?!\w)/g, '$1').replace(/\\([^\w\s])/g, '$1')); // Markdown to plain text
const paused = new Map(); // service -> time until which it has asked for a break

// Four services that offer free searching without an account. Each has its own hourly or daily allowance.
async function service(name, url, headers, tool, args, signal, retry = true) {
  if (paused.get(name) > Date.now()) throw new Error('Free limit reached');
  const r = await fetch(url, { method: 'POST', signal, headers: { 'User-Agent': UA, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } }) });
  const body = await r.text(), data = body.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).join('') || body;
  let reply = {}; try { reply = JSON.parse(data); } catch { /* an error page */ }
  const said = reply.result?.content?.[0]?.text ?? '', trouble = !r.ok || reply.error || reply.result?.isError;
  let found; try { found = JSON.parse(said); } catch { /* a message instead of results */ }
  found = found?.results ?? found?.data;
  if (r.status === 429 || (!found && /limit|quota|too many/i.test(said + reply.error?.message))) {
    const rest = +r.headers.get('retry-after') || +/retry_after_seconds"?:\s*(\d+)/.exec(said)?.[1] || 1800;
    paused.set(name, Date.now() + Math.min(3600, Math.max(30, rest)) * 1000);
    throw new Error('Free limit reached');
  }
  const list = Array.isArray(found) ? found : found?.web || [];
  if (trouble || !list.length) { // Parallel sometimes answers empty once, then works
    if (!retry || trouble) throw new Error((reply.error?.message || said || 'HTTP ' + r.status).slice(0, 160));
    await sleep(250, undefined, { signal });
    return service(name, url, headers, tool, args, signal, false);
  }
  return list.map((x) => {
    const text = unmark([x.excerpts, x.contents?.highlights, x.content, x.raw_content, x.snippets, x.description].flat().filter(Boolean).join('\n'));
    return { via: name, title: x.title || x.url, url: x.url, text, date: x.publish_date || x.published_date || x.page_age?.slice(0, 10), rich: true, short: text.length < 400 };
  });
}
const PARALLEL = ['Parallel', 'https://search.parallel.ai/mcp', {}], TAVILY = ['Tavily', 'https://mcp.tavily.com/mcp/', { 'X-Tavily-Access-Mode': 'keyless' }];
const FIRECRAWL = ['Firecrawl', 'https://mcp.firecrawl.dev/v2/mcp', {}], YOU = ['You.com', 'https://api.you.com/mcp?profile=free', {}];
const ENGINES = [
  (ask, queries, signal, session) => service(...PARALLEL, 'web_search', { objective: ask, search_queries: queries.length > 1 ? queries : [...queries, keywords(queries[0])], session_id: session }, signal),
  (ask, [query], signal) => service(...TAVILY, 'tavily_search', { query, max_results: 10 }, signal),
  (ask, [query], signal) => service(...FIRECRAWL, 'firecrawl_search', { query, limit: 10 }, signal),
  (ask, [query], signal) => service(...YOU, 'you-search', { query, count: 10, highlights: true }, signal), // only 100 a day, so it is the reserve
];
// Starts with one service and moves on to the next when it refuses. "turn" spreads the parts of a deep search over the first three.
async function search(ask, queries, signal, session, turn = 0) {
  let trouble;
  const order = [turn, turn + 1, turn + 2].map((i) => ENGINES[i % 3]).concat(ENGINES[3]);
  for (const engine of order) try { return await engine(ask, queries, signal, session); } catch (e) { signal.throwIfAborted(); trouble ??= e; }
  throw trouble;
}
// Reads what a plain download cannot: PDFs and pages built by scripts.
const readHard = (urls, question, signal, session) => service(...PARALLEL, 'web_fetch', { urls, objective: question.slice(0, 200), session_id: session }, signal)
  .catch(() => { signal.throwIfAborted(); return service(...TAVILY, 'tavily_extract', { urls, query: question.slice(0, 200) }, signal); });
const mwmbl = async (q, signal) => ((await json('https://api.mwmbl.org/api/v2/search/?q=' + encodeURIComponent(keywords(q)), signal)).results || []).slice(0, 8)
  .map((r) => ({ title: strip(r.title), url: r.url, text: strip(r.content) }));

async function news(q, signal) {
  const xml = await (await api('https://www.bing.com/news/search?format=rss&q=' + encodeURIComponent(keywords(q)), signal)).text();
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 8).map(([, item]) => {
    const f = (k) => strip(decode(new RegExp(`<${k}>([\\s\\S]*?)</${k}>`).exec(item)?.[1] || ''));
    const link = new URL(f('link'));
    return { title: f('title'), url: link.searchParams.get('url') || link.href, text: f('description'), date: f('pubDate').slice(5, 16) };
  });
}
async function wikipedia(q, signal, lang = 'en') {
  const j = await json(`https://${lang}.wikipedia.org/w/api.php?action=query&generator=search&gsrlimit=4&prop=extracts&exintro=1&explaintext=1&exlimit=4&format=json&gsrsearch=` + encodeURIComponent(keywords(q)), signal);
  return Object.values(j.query?.pages || {}).map((p) => ({ title: p.title + ' (Wikipedia)', url: `https://${lang}.wikipedia.org/wiki/` + encodeURIComponent(p.title.replace(/ /g, '_')), text: p.extract || '' }));
}
// Reads whole Wikipedia articles by name. No search service is involved, so this still works when their free limits are used up.
async function articles(names, signal) {
  const wiki = 'https://en.wikipedia.org/', at = (title) => wiki + 'wiki/' + encodeURIComponent(title.trim().replace(/ /g, '_')), found = new Map();
  const read = async (url) => { const p = await readPage(url, signal); if (/may (?:also )?refer to:/.test(p.text.slice(0, 400))) throw Object.assign(new Error('Several articles have this name'), { status: 404 }); found.set(url, p); };
  const wrong = (await Promise.all(names.map((n) => read(at(n)).then(() => '', (e) => (e.status === 404 ? n : ''))))).filter(Boolean);
  if (wrong.length) { // no such article: one search for all of these names, because Wikipedia allows only a few searches in a row
    const hits = (await json(wiki + 'w/api.php?action=query&list=search&srlimit=3&format=json&srsearch=' + encodeURIComponent(wrong.map((n) => `(${keywords(n)})`).join(' OR ')), signal)).query?.search || [];
    const asked = new Set(wrong.flatMap(words)), close = (t) => { const w = words(t); return w.filter((x) => asked.has(x)).length * 2 >= w.length; };
    await Promise.allSettled(hits.filter((h) => close(h.title)).map((h) => read(at(h.title))));
  }
  return [...found].map(([url, p]) => ({ title: p.title.replace(/ [-–] Wikipedia$/, '') + ' (Wikipedia)', url, text: p.text.slice(0, 150000), full: true }));
}
async function papers(q, signal) {
  const j = await json('https://api.openalex.org/works?per_page=6&select=display_name,doi,id,publication_date,abstract_inverted_index&search=' + encodeURIComponent(keywords(q)), signal);
  return (j.results || []).filter((w) => w.abstract_inverted_index).map((w) => {
    const out = [];
    for (const [word, at] of Object.entries(w.abstract_inverted_index)) for (const i of at) out[i] = word;
    return { title: strip(w.display_name), url: w.doi || w.id, text: strip(out.join(' ')), date: w.publication_date, full: true };
  });
}
const hackerNews = async (q, signal) => ((await json('https://hn.algolia.com/api/v1/search?tags=story&hitsPerPage=5&query=' + encodeURIComponent(keywords(q)), signal)).hits || [])
  .map((h) => ({ title: h.title, url: h.url || 'https://news.ycombinator.com/item?id=' + h.objectID, text: strip(h.story_text), date: h.created_at?.slice(0, 10) }));
const github = async (q, signal) => ((await json('https://api.github.com/search/repositories?per_page=4&q=' + encodeURIComponent(keywords(q)), signal)).items || [])
  .map((r) => ({ title: r.full_name + ' (GitHub)', url: r.html_url, text: `${r.description || ''} Stars: ${r.stargazers_count}. Language: ${r.language}. Last push: ${r.pushed_at}.`, date: r.pushed_at?.slice(0, 10) }));

// Only in the deepest search: medical and life-science papers, then forum and social posts, which count for less.
const medicine = async (q, signal) => ((await json('https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&pageSize=6&resultType=core&query=' + encodeURIComponent(keywords(q)), signal)).resultList?.result || [])
  .filter((w) => w.abstractText && w.doi).map((w) => ({ title: strip(w.title), url: 'https://doi.org/' + w.doi, text: strip(w.abstractText), date: w.firstPublicationDate, full: true }));
const bluesky = async (q, signal) => ((await json('https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?sort=top&limit=8&q=' + encodeURIComponent(keywords(q)), signal)).posts || [])
  .map((p) => ({ title: `Post by ${p.author.handle} (Bluesky)`, url: `https://bsky.app/profile/${p.author.handle}/post/${p.uri.split('/').pop()}`, text: p.record.text || '', date: p.record.createdAt?.slice(0, 10), full: true, social: true }));
const lemmy = async (q, signal) => ((await json('https://lemmy.world/api/v3/search?type_=Posts&sort=TopAll&limit=6&q=' + encodeURIComponent(keywords(q)), signal)).posts || [])
  .map((p) => ({ title: p.post.name + ' (Lemmy)', url: p.post.ap_id, text: p.post.body || p.post.name, date: p.post.published?.slice(0, 10), full: true, social: true }));

// ---------- OSINT: passive public records for any domain, IP address or CVE named in the question ----------
const doc = (title, url, lines) => { const text = lines.filter(Boolean).join('\n'); return text ? [{ title, url, text, full: true, osint: true }] : []; };
const dates = (r) => (r.events || []).map((e) => `${e.eventAction}: ${e.eventDate?.slice(0, 10)}`);

const osint = {
  async registration(d, signal) {
    const r = await json('https://rdap.org/domain/' + d, signal);
    const registrar = r.entities?.find((e) => e.roles?.includes('registrar'))?.vcardArray?.[1]?.find((v) => v[0] === 'fn')?.[3];
    return doc('Domain registration for ' + d, 'https://rdap.org/domain/' + d, [`Domain: ${d}`, registrar && 'Registrar: ' + registrar, ...dates(r), 'Status: ' + (r.status || []).join(', '), 'Nameservers: ' + (r.nameservers || []).map((n) => n.ldhName).join(', ')]);
  },
  async certificates(d, signal) {
    const rows = await json(`https://crt.sh/?q=${d}&output=json`, signal);
    const names = [...new Set(rows.flatMap((r) => r.name_value.split('\n')))];
    return doc('Certificates and subdomains of ' + d, 'https://crt.sh/?q=' + d, names.length ? [`${names.length} names in public certificate logs for ${d}:`, names.slice(0, 80).join(', ')] : []);
  },
  async dns(d, signal) {
    const rows = await Promise.all(['A', 'AAAA', 'MX', 'NS', 'TXT'].map(async (type) => {
      const j = await json(`https://cloudflare-dns.com/dns-query?name=${d}&type=${type}`, signal, { headers: { Accept: 'application/dns-json' } });
      return j.Answer?.length && `${type} records: ` + j.Answer.map((a) => a.data).join(', ');
    }));
    return doc('DNS records of ' + d, `https://dns.google/query?name=${d}`, rows);
  },
  async archive(d, signal) {
    const at = (n) => json(`https://web.archive.org/cdx/search/cdx?url=${d}&output=json&fl=timestamp&limit=${n}`, signal).then((r) => r[1]?.[0]?.replace(/^(\d{4})(\d\d)(\d\d).*/, '$1-$2-$3'));
    const [first, last] = await Promise.all([at(1), at(-1)]);
    return doc('Web archive history of ' + d, `https://web.archive.org/web/*/${d}`, first ? [`First archived copy of ${d}: ${first}`, `Latest archived copy: ${last}`] : []);
  },
};
async function network(ip, signal) {
  const r = await json('https://rdap.org/ip/' + ip, signal);
  return doc('Network owner of ' + ip, 'https://rdap.org/ip/' + ip, [`IP: ${ip}`, `Range: ${r.startAddress} to ${r.endAddress}`, r.name && 'Network: ' + r.name, r.country && 'Country: ' + r.country, ...dates(r)]);
}
async function vulnerability(id, signal) {
  const c = (await json('https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=' + id, signal)).vulnerabilities?.[0]?.cve;
  const m = c && Object.values(c.metrics || {})[0]?.[0]?.cvssData;
  return c ? doc(id + ' in the NVD', 'https://nvd.nist.gov/vuln/detail/' + id, [`${id}, published ${c.published?.slice(0, 10)}`, m && `CVSS ${m.version}: ${m.baseScore} ${m.baseSeverity || ''}`, c.descriptions?.find((x) => x.lang === 'en')?.value]) : [];
}
export function targets(q) {
  const ips = (q.match(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g) || []).filter((ip) => net.isIPv4(ip) && !privateIp(ip));
  const domains = (q.toLowerCase().match(/\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}\b/g) || []).map((d) => d.replace(/^www\./, ''));
  return { ips, domains: [...new Set(domains)].slice(0, 2), cves: (q.toUpperCase().match(/\bCVE-\d{4}-\d{4,}\b/g) || []).slice(0, 3) };
}

// ---------- ranking ----------
function chunk(text) {
  const out = []; let cur = '';
  for (const part of text.split('\n').flatMap((l) => (l.length > 900 ? l.match(/[\s\S]{1,700}(?:[.!?]\s|\s|$)|[\s\S]{1,700}/g) : [l]))) {
    if (cur && cur.length + part.length > 800) { out.push(cur); cur = ''; }
    cur += (cur ? '\n' : '') + part;
  }
  if (cur) out.push(cur);
  return out;
}

// BM25 over passages from every page; returns numbered sources with their best passages.
export function rank(docs, weights, { chars, perDoc = 3, recent = false, lead = () => false, leads = perDoc }) {
  const passages = docs.flatMap((d) => chunk(d.text).map((text, i) => {
    const tf = new Map(); const w = words(d.title + ' ' + text);
    for (const t of w) if (weights.has(t)) tf.set(t, (tf.get(t) || 0) + 1);
    return { d, text, tf, len: w.length, first: !i };
  }));
  const avg = passages.reduce((a, p) => a + p.len, 0) / (passages.length || 1);
  const df = new Map();
  for (const p of passages) for (const t of p.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  for (const p of passages) {
    p.score = p.d.osint ? 1000 : 0; // official records first
    for (const [t, n] of p.tf) p.score += weights.get(t) * Math.log(1 + (passages.length - df.get(t) + 0.5) / (df.get(t) + 0.5)) * (n * 2.2) / (n + 1.2 * (0.25 + 0.75 * p.len / avg));
    if (p.d.social) p.score /= 2;
    if ((p.text.match(/^[↑^] /gm) || []).length * 2 >= p.text.split('\n').length) p.score /= 4; // footnotes repeat the words of a page without its facts
  }
  // For "latest" questions, a page over a year old counts for less with every year.
  if (recent) for (const p of passages) { const years = (Date.now() - Date.parse(p.d.date)) / 3.156e10; if (years > 1 && !p.d.osint) p.score /= years * 2; }
  // Then the articles that were asked for by name: how they begin and their best passages.
  for (const d of docs.filter(lead)) passages.filter((p) => p.d === d).sort((a, b) => b.first - a.first || b.score - a.score).slice(0, leads).forEach((p) => { p.score += 500; });
  passages.sort((a, b) => b.score - a.score);
  const picked = new Map(), seen = new Set(); let used = 0;
  for (const p of passages) {
    const key = p.text.replace(/\W+/g, '').slice(0, 90), list = picked.get(p.d) || [];
    if (!p.score || list.length >= (lead(p.d) ? leads : perDoc) || seen.has(key) || used + p.text.length > chars) continue;
    seen.add(key); used += p.text.length; picked.set(p.d, [...list, p.text]);
  }
  return [...picked].map(([d, ps], i) => ({ id: i + 1, title: d.title, url: d.url, date: d.date || '', via: d.via, text: ps.join('\n[…]\n') }));
}

export const asPrompt = (sources) => sources.map((s) => `[${s.id}] ${s.title} (${new URL(s.url).hostname}${s.date ? ', ' + s.date : ''})\n${s.text}`).join('\n\n');

// ---------- pipeline ----------
const limiter = (n) => { let active = 0; const queue = []; const next = () => { while (active < n && queue.length) { active++; queue.shift()().finally(() => { active--; next(); }); } }; return (fn) => new Promise((done) => { queue.push(() => fn().finally(done)); next(); }); };
const until = (p, s) => new Promise((ok, no) => { p.then(ok, no); if (s.aborted) no(s.reason); s.addEventListener('abort', () => no(s.reason), { once: true }); });
const urlKey = (u) => { const x = new URL(u); return x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/$/, '') + x.search; };

const LEVELS = [
  { rounds: 0, limit: 3500, budget: 12, chars: 14000 }, // fast
  { rounds: 0, limit: 7000, budget: 45, chars: 16000 }, // deep
  { rounds: 4, limit: 9000, budget: 260, chars: 30000 }, // deepest: also follows links, for at most 100 seconds
];

// plan(sources|null) returns more searches: first from the question alone, later from what is still missing.
// A search is a query, { ask, queries } for a part of the question that gets its own search, or { article } for a Wikipedia article to read.
// quick returns as soon as there is something to answer from. The planned searches then continue in the background without using up
// the services' free limits. early(sources) gets the first results while the deeper levels go on. dig(list) waits for them and searches for what is still missing, stop() ends them.
export async function gather(question, { plan = async () => [], emit = () => {}, signal: outer = new AbortController().signal, depth = 0, quick = false, early = () => {} } = {}) {
  const own = new AbortController(), signal = AbortSignal.any([outer, own.signal]);
  const docs = new Map(), asked = new Set([question.toLowerCase()]), weights = new Map(), frontier = new Map(), started = Date.now();
  const { rounds, limit: usual, budget, chars: room } = LEVELS[depth], session = randomUUID(), slot = limiter(depth > 1 ? 32 : 16);
  let reads = 0, read = 0, wavesDone = 0;
  const { ips, domains, cves } = targets(question), records = ips.length + domains.length + cves.length > 0;
  const certs = depth > 0 || /subdomain|certificat|zertifikat|osint|infrastru/i.test(question); // crt.sh is slow, so only when it matters
  const recent = /\b(latest|newest|recent|current|currently|now|today|news|neu(?:e|er|es)?ste[nrs]?|aktuell\w*|heute|jetzt)\b/i.test(question);
  const german = /\b(der|das|und|ist|wer|wie|wann|warum|welche[rs]?|gibt|für|nicht|eine?|wurde)\b/i.test(question);
  const patient = depth > 0 || (certs && domains.length > 0), limit = patient ? Math.max(usual, 7000) : usual;
  const weigh = (q, w) => { for (const t of words(q)) weights.set(t, Math.max(w, weights.get(t) || 0)); };
  weigh(question, 2);
  const need = weights.size < 3 ? weights.size : Math.min(3, Math.ceil(weights.size / 2)); // question words a result must share
  const relevant = (h) => h.osint || new Set(words(h.title + ' ' + h.text).filter((t) => weights.has(t))).size >= need;

  const add = (h, via, later = false) => {
    let key; try { key = urlKey(h.url); } catch { return null; }
    const known = docs.get(key);
    if (known && h.full && h.text.length > known.text.length) Object.assign(known, { text: h.text, full: true, later }); // the whole article replaces the snippet a search found
    if (known || !relevant(h)) return null;
    const d = { ...h, via, title: h.title.replace(/\s+/g, ' ').trim(), later }; docs.set(key, d);
    emit('page', { title: d.title, url: d.url, via, text: d.text.slice(0, 700) });
    return d;
  };
  const collect = (links) => { // links that mention what was asked wait their turn
    if (depth < 2) return;
    for (const { url, text } of links) {
      const key = urlKey(url); if (docs.has(key) || frontier.has(key) || /[/.](login|signin|signup|register|share|privacy|terms|cart)\b/i.test(url)) continue;
      let path = ''; try { path = decodeURIComponent(new URL(url).pathname).replace(/[-_/.]/g, ' '); } catch { /* odd address */ }
      const has = new Set(words(text + ' ' + path).filter((t) => weights.has(t)));
      if (has.size >= Math.min(2, need)) frontier.set(key, { url, text, score: [...has].reduce((n, t) => n + weights.get(t), 0) });
    }
  };
  const open = async (d, stop, hard) => {
    let ok = true;
    try {
      const page = await readPage(d.url, stop).catch((e) => {
        if (e.status !== 404 && e.status !== 410) throw e;
        return readPage('https://web.archive.org/web/2id_/' + d.url, stop); // the page is gone, try its archived copy
      });
      if (page.text.length > d.text.length) d.text = page.text.slice(0, 40000);
      if (page.text.length < 400) hard.push(d);
      collect(page.links);
      read++;
    } catch (e) { ok = false; if (e.pdf) hard.push(d); }
    emit('read', { url: d.url, ok });
  };
  // Follows the most promising links found so far, at most four per site.
  const follow = async (stop) => {
    const sites = new Map(), next = [...frontier].sort((a, b) => b[1].score - a[1].score).filter(([, l]) => { const h = new URL(l.url).hostname, n = (sites.get(h) || 0) + 1; sites.set(h, n); return n <= 4; }).slice(0, 28);
    await Promise.all(next.map(([key, l]) => {
      frontier.delete(key); docs.has(key) || reads++;
      return slot(async () => {
        try {
          const page = await readPage(l.url, stop); read++; collect(page.links); emit('read', { url: l.url, ok: true });
          if (!stop.aborted) add({ title: page.title || l.text, url: l.url, text: page.text.slice(0, 40000) }, 'a link');
        } catch { /* dead or closed page */ }
      });
    }));
    return next.length;
  };

  const wave = async (groups, first, ms, titles = [], cheap = false) => {
    const over = new AbortController(), stop = AbortSignal.any([signal, over.signal, AbortSignal.timeout(ms)]), reading = [], hard = [];
    const run = (via, hits) => hits.then((list) => {
      if (stop.aborted) return;
      for (const h of list) {
        const d = add(h, h.via || via, !first && wavesDone);
        if (d && !d.full && !(d.rich && !d.short && !depth) && reads < budget) { reads++; reading.push(slot(() => open(d, stop, hard))); }
      }
    }, (e) => { if (!stop.aborted) emit('miss', { via, error: e.message }); });
    const queries = groups.flatMap((g) => g.queries), turn = first ? 0 : 1 + wavesDone++;
    for (const q of queries) emit('query', { q });
    const main = Promise.all(cheap ? [] : groups.map((g, i) => run('Web search', search(g.ask, g.queries, stop, session, depth ? turn + i : 0))));
    const jobs = [main, ...(titles.length ? [run('Wikipedia', articles(titles, stop))] : queries.length ? [run('Wikipedia', wikipedia(queries[0], stop))] : []), ...queries.slice(0, 5).flatMap((q) => [run('Mwmbl', mwmbl(q, stop)), run('Bing News', news(q, stop))])];
    if (first) {
      jobs.push(run('OpenAlex', papers(question, stop)), run('Hacker News', hackerNews(question, stop)), run('GitHub', github(question, stop)),
        ...domains.flatMap((d) => [run('RDAP', osint.registration(d, stop)), ...(certs ? [run('crt.sh', osint.certificates(d, stop))] : []), run('DNS', osint.dns(d, stop)), run('Wayback Machine', osint.archive(d, stop))]),
        ...ips.map((ip) => run('RDAP', network(ip, stop))), ...cves.map((c) => run('NVD', vulnerability(c, stop))));
      if (depth > 1) jobs.push(run('Europe PMC', medicine(question, stop)), run('Bluesky', bluesky(question, stop)), run('Lemmy', lemmy(question, stop)));
      if (german) jobs.push(run('Wikipedia', wikipedia(question, stop, 'de')));
    } else if (depth > 1) jobs.push(follow(stop));
    // Once the search service has answered, slow sites get only a little more time. Public records are always waited for in the deeper levels.
    const grace = () => {
      const rich = [...docs.values()].filter((d) => d.rich).length;
      if (depth) return records ? 0 : [0, 1800, 3500][depth];
      if (patient || (quick ? (first ? !rich : cheap) : docs.size < 8)) return 0;
      return records ? 1500 : !quick || rich < 4 ? 600 : first ? 100 : 1200;
    };
    const enough = main.then(() => new Promise((done) => { const ms = grace(); if (ms) setTimeout(done, ms); }));
    await until(Promise.race([Promise.all(jobs).then(() => Promise.all(reading)), enough]), stop).catch(() => signal.throwIfAborted());
    over.abort();
    if (first) early(pick(9000));
    if (depth && hard.length) { // PDFs and script-built pages, ten at most
      const byKey = new Map(hard.slice(0, 10).map((d) => [urlKey(d.url), d]));
      const pages = await readHard([...byKey.values()].map((d) => d.url), question, AbortSignal.any([signal, AbortSignal.timeout(depth > 1 ? 5000 : 2500)]), session).catch(() => { signal.throwIfAborted(); return []; });
      for (const p of pages) { const d = byKey.get(urlKey(p.url)); if (d && p.text.length > d.text.length) { d.text = p.text.slice(0, 40000); read++; emit('read', { url: d.url, ok: true }); } }
    }
  };

  const fresh = (list) => list.filter((q) => q && !asked.has(q.toLowerCase()) && asked.add(q.toLowerCase())).slice(0, 4);
  // The question word that nearly all of the best results share is the topic. Pages without it only look relevant.
  const pick = (chars, part = '') => {
    const all = [...docs.values()].map((d) => ({ d, has: new Set(words(d.title + ' ' + d.text)) })), best = all.filter((x) => x.d.rich);
    const share = (t) => best.filter((x) => x.has.has(t)).length / best.length, own = [...new Set(words(question))];
    const top = best.length > 3 ? Math.max(0, ...own.map(share)) : 0, topic = top >= 0.8 ? own.filter((t) => share(t) === top) : [];
    const w = part ? new Map([...weights].map(([t, n]) => [t, n / 4])) : weights; // one part of the report: its own words count most
    for (const t of words(part)) w.set(t, 3);
    return rank(all.filter((x) => x.d.osint || x.d.later || topic.every((t) => x.has.has(t))).map((x) => x.d), w, { chars, recent, lead: (d) => d.full && d.later === wavesDone, leads: wavesDone > 1 ? 4 : 3 }); // one more when searching again for a missing fact, before that it crowds out good pages
  };
  const more = async (sources, ms, cheap = false) => {
    const list = await plan(sources), titles = fresh(list.filter((g) => g?.article).map((g) => g.article.replace(/\s*(?:[-–|]|\(Wikipedia).*$/, (m) => (/wikipedia/i.test(m) ? '' : m)))), queries = fresh(list.filter((q) => typeof q === 'string'));
    const groups = list.filter((g) => g?.ask).map((g) => ({ ask: g.ask, queries: fresh(g.queries) })).filter((g) => g.queries.length);
    if (queries.length) groups.unshift({ ask: question, queries });
    if (!groups.length && !titles.length && !(sources && frontier.size)) return false;
    for (const q of [...titles, ...groups.flatMap((g) => g.queries)]) weigh(q, 1);
    await wave(groups, false, ms, titles, cheap);
    return true;
  };

  const start = wave([{ ask: question, queries: [question] }], true, limit), planned = more(null, limit, quick);
  planned.catch(() => {}); // reported below, or by dig
  await start; if (!quick || !docs.size || ![...docs.values()].some((d) => d.rich)) await planned;
  for (let i = 0; i < rounds && Date.now() - started < 80000; i++) if (!await more(pick(9000), limit)) break;
  signal.throwIfAborted();
  const result = () => ({ sources: pick(room), pick, dig, stop: () => own.abort(), terms: [...weights.keys()], found: docs.size, read, thin: [...docs.values()].some((d) => d.rich) ? false : [...paused.values()].some((t) => t > Date.now()) ? 'limit' : 'down' });
  const dig = async (list) => { await planned; plan = async () => list; await more([], 6000); signal.throwIfAborted(); return result(); };
  return result();
}

// ---------- answer check ----------
const CITE = /\[(\d+(?:\s*,\s*\d+)*)\]/g;
const numbers = (s) => s.replace(/(\d)[,.\u00a0\u202f](?=\d{3}(?!\d))/g, '$1').match(/\d+(?:\.\d+)?/g) || [];

// Keeps the three citations that best support each sentence, then flags numbers no cited source contains.
export function check(answer, sources) {
  const facts = new Map(sources.map((s) => { const t = `${s.title} ${s.date} ${s.text}`; return [s.id, { numbers: new Set(numbers(t)), words: new Set(words(t)) }]; }));
  const flags = [];
  answer = answer.replace(/(\[\d[\d, ]*\])\s*,\s*(?=\[\d)/g, '$1'); // [1], [2] becomes [1][2], so dropping one leaves no comma behind
  const parts = answer.split(/(\n+|(?<=[.!?](?:\s?\[[\d, ]+\])*)\s+(?=[\p{Lu}*"“]))/u).map((part) => {
    if (!part.trim()) return part;
    const bare = part.replace(CITE, ''), claimed = numbers(bare.replace(/^\s*\d+[.)]\s/, '')).filter((n) => n.length > 1), stems = new Set(words(bare));
    const cited = [...new Set([...part.matchAll(CITE)].flatMap((m) => m[1].split(',').map(Number)))].filter((id) => facts.has(id));
    const shared = (id) => [...stems].filter((w) => facts.get(id).words.has(w)).length, proven = (id) => claimed.filter((n) => facts.get(id).numbers.has(n)).length;
    const strong = cited.filter((id) => shared(id) > 1 && (!claimed.length || proven(id)));
    const keep = new Set((strong.length ? strong : cited).sort((a, b) => proven(b) - proven(a) || shared(b) - shared(a)).slice(0, 3));
    const text = part.replace(CITE, (_, ids) => ids.split(',').map(Number).filter((id) => keep.has(id)).map((id) => `[${id}]`).join('')).replace(/(?:\s*,)+(?=\s*[.;!?](?:\s|$))|,(?=\s*,)/g, '').replace(/ +(?=[.,;:!?](?:\s|$))/g, '');
    const missing = claimed.filter((n) => !(keep.size ? [...keep] : [...facts.keys()]).some((id) => facts.get(id).numbers.has(n)));
    if (!missing.length) return text;
    // Often the number is right and only the citation is wrong: then the source that has all of these numbers and most of the words is added.
    const said = [...stems].filter((w) => !/\d/.test(w)), agree = (id) => said.filter((w) => facts.get(id).words.has(w)).length;
    const right = keep.size && [...facts.keys()].filter((id) => missing.every((n) => facts.get(id).numbers.has(n)) && agree(id) > 1 && agree(id) * 5 >= said.length * 3).sort((a, b) => agree(b) - agree(a))[0];
    if (right) return text.replace(/\](?!.*\[\d)/s, `][${right}]`);
    flags.push({ sentence: text.trim(), missing });
    return text;
  });
  return { answer: parts.join(''), flags };
}
