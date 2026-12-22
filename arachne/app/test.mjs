// Offline self-check: node test.mjs
import assert from 'node:assert/strict';
import { asPrompt, check, gather, htmlToText, pageLinks, privateIp, rank, readPage, targets, words } from './engine.mjs';
import { readExif, sharedWords } from './photo.mjs';

// text extraction
const page = htmlToText('<title>A &amp; B</title><nav>menu</nav><article><h1>Hi</h1><script>evil()</script><p title="a">One&#39;s <b>two</b></p></article>');
assert.deepEqual(page, { title: 'A & B', text: "Hi\nOne's two" });

for (const bad of ['<!--', '<script ', '<a "', '<article ', '<', '<p\n']) { const t = performance.now(); htmlToText(bad.repeat(1.5e6 / bad.length)); assert(performance.now() - t < 1500, 'slow on ' + bad); }

// local addresses are never fetched
for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1']) assert(privateIp(ip), ip);
for (const ip of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '2606:4700::1111']) assert(!privateIp(ip), ip);
for (const url of ['http://127.0.0.1:1/', 'http://localhost/', 'http://[::1]/', 'http://2130706433/', 'file:///c:/x', 'http://user@example.com/']) await assert.rejects(readPage(url, AbortSignal.timeout(3000)), /Private|Unsupported/, url);

// OSINT targets
assert.deepEqual(targets('who owns www.Example.com, 8.8.8.8 and 192.168.0.1? see CVE-2024-3094'), { ips: ['8.8.8.8'], domains: ['example.com'], cves: ['CVE-2024-3094'] });
assert.deepEqual(targets('how tall is the Eiffel Tower'), { ips: [], domains: [], cves: [] });

// ranking: word forms match, the relevant page wins, duplicates are dropped
assert.deepEqual(words('galaxies galaxy'), ['galaxi', 'galaxi']);
const docs = [
  { title: 'Cake', url: 'https://a.test/', text: 'A recipe for cake without sugar and with plenty of apples.' },
  { title: 'Ollama', url: 'https://b.test/', text: 'Ollama was founded in 2021 by Jeffrey Morgan and Michael Chiang.' },
  { title: 'Ollama', url: 'https://c.test/', text: 'Ollama was founded in 2021 by Jeffrey Morgan and Michael Chiang.' },
];
const sources = rank(docs, new Map(words('ollama founders').map((w) => [w, 2])), { chars: 5000 });
assert.deepEqual(sources.map((s) => [s.id, s.url]), [[1, 'https://b.test/']]);
assert.match(asPrompt(sources), /^\[1\] Ollama \(b\.test\)\nOllama was founded/);
assert.deepEqual(rank([], new Map(), { chars: 100 }), []);
const dated = [{ title: 'Blender release', url: 'https://old.test/', date: '2022-03-02', text: 'Blender release Blender release Blender release notes.' }, { title: 'Blender', url: 'https://new.test/', date: new Date().toISOString().slice(0, 10), text: 'The Blender release is out.' }];
const topOf = (recent) => rank(dated, new Map([['blende', 2], ['releas', 2]]), { chars: 5000, recent })[0].url;
assert.deepEqual([topOf(false), topOf(true)], ['https://old.test/', 'https://new.test/']);

// answer check: supported claims pass, wrong numbers are flagged, unsupported or invented citations are removed
const src = [{ id: 1, title: 'Ollama funding', date: '', text: 'Ollama raised $65 million and has 9,000,000 users.' }, { id: 2, title: 'Ollama', date: '2026-07-09', text: 'Ollama was founded in 2021.' }, { id: 3, title: 'Cake', date: '', text: 'Bake for 30 minutes.' }];
const clean = 'Ollama raised $65 million [1]. Ollama has 9000000 users [1].\n1. Ollama was founded in 2021 [2].';
assert.deepEqual(check(clean, src), { answer: clean, flags: [] });
assert.deepEqual(check('Ollama raised $75 million [1]. Ollama was founded in 2021 [1].', src).flags.map((f) => f.missing), [['75'], ['2021']]);
assert.deepEqual(check('Ollama raised $65 million [1, 3][9].', src), { answer: 'Ollama raised $65 million [1].', flags: [] });
assert.deepEqual(check('', src), { answer: '', flags: [] });
assert.equal(check('Ollama raised money [9]. Fine [1] .', src).answer, 'Ollama raised money. Fine [1].');
assert.equal(check('Ollama raised [1], [8], [9]. A, b, c.', src).answer, 'Ollama raised [1]. A, b, c.');
const many = [1, 2, 3, 4, 5].map((id) => ({ id, title: 'Coelacanth', date: '', text: id === 5 ? 'The coelacanth was caught alive in 1938.' : 'The coelacanth was caught.' }));
assert.equal(check('The coelacanth was caught alive [1][2][3][4][5].', many).answer, 'The coelacanth was caught alive [1][2][5].');

// links inside pages: resolved, cleaned, and safe on malformed input
assert.deepEqual(pageLinks('<a href="/x?a=1&amp;b=2#top">Read <b>more</b></a><a href="mailto:a@b.c">m</a><a href=\'javascript:1\'>j</a><a name="n">n</a>', 'https://a.test/p/'), [{ url: 'https://a.test/x?a=1&b=2', text: 'Read more' }]);
for (const bad of ['<a ', "<a href='x' ", '<a href=x>', '<a href=x><b']) { const t = performance.now(); assert(pageLinks(bad.repeat(1.5e6 / bad.length), 'https://a.test/').length <= 400); assert(performance.now() - t < 1500, 'slow on ' + bad); }

// Japanese and Chinese text matches without spaces
assert(words('かに道楽本店の営業時間').includes('道楽'));

// photo: saved location, both byte orders, south and west, no fix, damaged data
function tiff({ le = true, lat = [48, 51, 29.6], ns = 'N', lon = [2, 17, 40.2], ew = 'E' } = {}) {
  const b = Buffer.alloc(320), w16 = (v, o) => (le ? b.writeUInt16LE(v, o) : b.writeUInt16BE(v, o)), w32 = (v, o) => (le ? b.writeUInt32LE(v, o) : b.writeUInt32BE(v, o));
  const entry = (o, tag, type, count, v) => { w16(tag, o); w16(type, o + 2); w32(count, o + 4); if (typeof v === 'string') b.write(v, o + 8, 'latin1'); else w32(v, o + 8); };
  b.write(le ? 'II' : 'MM', 0, 'latin1'); w16(42, 2); w32(8, 4); w16(3, 8);
  entry(10, 0x0110, 2, 9, 200); entry(22, 0x8769, 4, 1, 60); entry(34, 0x8825, 4, 1, 90); b.write('iPhone X\0', 200, 'latin1');
  w16(1, 60); entry(62, 0x9003, 2, 20, 210); b.write('2026:07:14 21:03:00\0', 210, 'latin1');
  w16(4, 90); entry(92, 1, 2, 2, ns); entry(104, 2, 5, 3, 240); entry(116, 3, 2, 2, ew); entry(128, 4, 5, 3, 264);
  for (const [a, o] of [[lat, 240], [lon, 264]]) a.forEach((v, i) => { w32(Math.round(v * 100), o + i * 8); w32(100, o + i * 8 + 4); });
  return b;
}
for (const le of [true, false]) { const e = readExif(tiff({ le })); assert(Math.abs(e.lat - 48.858222) < 1e-5 && Math.abs(e.lon - 2.2945) < 1e-5); assert.equal(e.camera, 'iPhone X'); assert.equal(e.time, '2026:07:14 21:03:00'); }
{ const e = readExif(tiff({ ns: 'S', ew: 'W' })); assert(e.lat < 0 && e.lon < 0); }
assert.equal(readExif(tiff({ lat: [0, 0, 0], lon: [0, 0, 0] })).lat, undefined);
assert.equal(readExif(tiff({ lat: [95, 0, 0] })).lat, undefined);
for (let n = 0; n < 320; n += 7) readExif(tiff().subarray(0, n)); // must never throw
assert.deepEqual(readExif(Buffer.from('not a photo')), {});

// photo: a whole name on a page is proof, single common words are not
assert.equal(sharedWords(['TAUBE NICINSKI', '1477'], 'Stolperstein: hier wohnte Taube Nicinski').whole, true);
assert.equal(sharedWords(['FIGA PARA HISTÓRIA'], 'Uma viagem para a história').whole, false);
assert.deepEqual([...sharedWords(['Café 1871'], 'built in 1871, with a cafe')], ['café']);

// search services: a refusal (as an error or as a polite message) moves on to the next one and is remembered; all refusing is reported
const real = globalThis.fetch, calls = [];
const reply = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers });
let refuse = /parallel/;
globalThis.fetch = async (u, init) => {
  const host = new URL(u).hostname; calls.push(host);
  if (refuse.test(host)) return /parallel/.test(host) ? reply({ error: { message: 'free-tier rate limit' } }, 429, { 'Retry-After': '1800' }) : reply({ result: { content: [{ type: 'text', text: '{"code":"ip_rate_limit_exceeded","retry_after_seconds":60}' }] } });
  if (/you\.com|tavily|firecrawl/.test(host)) return reply({ result: { content: [{ type: 'text', text: JSON.stringify({ results: { web: [{ title: 'Zebra stripes', url: 'https://z.test/' + JSON.parse(init.body).params.arguments.query.length, contents: { highlights: ['Zebra stripes confuse flies.'] } }] } }) }] } });
  throw new Error('offline');
};
let got = await gather('zebra stripes flies');
assert.equal(got.thin, false); assert.equal(got.sources[0].via, 'Tavily');
calls.length = 0; got = await gather('zebra stripes flies again'); assert(!calls.includes('search.parallel.ai'), 'a service on a break is left alone');
refuse = /parallel|you\.com|tavily|firecrawl/; got = await gather('zebra stripes flies'); assert.equal(got.thin, 'limit'); assert.equal(got.sources.length, 0);
globalThis.fetch = real;
console.log('ok');
