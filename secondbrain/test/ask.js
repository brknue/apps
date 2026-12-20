'use strict';
// Ask my notes: picks matching notes, sends them with the key to OLLM's API, handles errors.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const brain = require('../brain');
const { ask, context } = require('../ask');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-ask-'));
(async () => {
  brain.load(dir);
  brain.write(dir, { title: 'Bike trip', body: '# Bike trip\n\nWe decided to ride to Lake Constance in May.' });
  assert.strictEqual(context(dir, 'What did I decide about the bike trip?')[0].title, 'Bike trip');
  assert.ok(context(dir, 'bike zebra').some((n) => n.title === 'Bike trip'), 'falls back to single words');

  let seen;
  const srv = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    seen = { auth: req.headers.authorization, origin: req.headers.origin, body: JSON.parse(b) };
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { content: 'In May. [[Bike trip]]' } }] }));
  }); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const r = await ask(dir, 'When is the bike trip?', { port, key: 'k1' });
  assert.strictEqual(r.answer, 'In May. [[Bike trip]]');
  assert.deepStrictEqual(r.sources.slice(0, 1), ['Bike trip']);
  assert.strictEqual(seen.auth, 'Bearer k1');
  assert.strictEqual(seen.origin, undefined, 'no Origin header, or OLLM refuses');
  assert.ok(seen.body.messages[0].content.includes('Lake Constance'));
  srv.close();
  await assert.rejects(ask(dir, 'x', { port: 0, key: '' }), /port and key/);
  await assert.rejects(ask(dir, 'x', { port, key: 'k' }), /not reachable/);
  console.log('ask ok');
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
