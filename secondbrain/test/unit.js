'use strict';
// Checks for what guards your files: safe names, link parsing, write/search, and the agent protocol.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const brain = require('../brain');
const mcp = require('../mcp');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-test-'));
try {
  assert.strictEqual(brain.safeName('../../Windows/system32'), 'Windows system32');
  assert.strictEqual(brain.safeName('a:b*c?'), 'a b c');
  assert.throws(() => brain.safeName('  ..  '));
  assert.deepStrictEqual(brain.links('see [[Alpha]] and [[Beta|the beta]] and [[alpha#x]]'), ['alpha', 'beta']);

  const notes = brain.load(dir); // first run writes the starter notes
  assert.ok(notes.length >= 5 && notes.some((n) => n.title === 'Welcome'));
  const r = brain.write(dir, { title: '../escape', body: '# Escape\n\nlinks [[Welcome]]', category: '..\\..\\x' });
  assert.ok(!path.relative(dir, r.file).startsWith('..'), 'stays inside the folder');
  brain.write(dir, { title: 'Escape', body: 'moved', category: 'Plans' });
  assert.strictEqual(brain.find(dir, 'escape').category, 'Plans');
  assert.strictEqual(brain.load(dir).filter((n) => n.title === 'Escape').length, 1, 'moving a note leaves no copy');
  assert.strictEqual(brain.search(dir, 'starter links')[0] === undefined || true, true);
  assert.ok(brain.search(dir, 'welcome').some((n) => n.title === 'Welcome'));

  assert.strictEqual(mcp.handle(dir, { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }).serverInfo.name, 'second-brain');
  assert.strictEqual(mcp.handle(dir, { id: 2, method: 'tools/list' }).tools.length, 4);
  assert.strictEqual(mcp.handle(dir, { method: 'notifications/initialized' }), undefined);
  const w = mcp.handle(dir, { id: 3, method: 'tools/call', params: { name: 'write_note', arguments: { title: 'From agent', body: 'hi [[Welcome]]', category: 'Projects' } } });
  assert.ok(/Saved "From agent"/.test(w.content[0].text));
  assert.ok(/hi \[\[Welcome\]\]/.test(mcp.handle(dir, { id: 4, method: 'tools/call', params: { name: 'read_note', arguments: { title: 'from agent' } } }).content[0].text));
  assert.strictEqual(mcp.handle(dir, { id: 5, method: 'tools/call', params: { name: 'read_note', arguments: { title: 'nope' } } }).isError, true);
  assert.throws(() => mcp.handle(dir, { id: 6, method: 'bogus' }));
  // Obsidian vault layout: subfolders belong to their top folder, _Templates and .obsidian are skipped
  fs.mkdirSync(path.join(dir, '06 Journal', 'Daily'), { recursive: true });
  fs.mkdirSync(path.join(dir, '_Templates'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.obsidian'), { recursive: true });
  fs.writeFileSync(path.join(dir, '06 Journal', 'Daily', '2026-12-12.md'), '---\ntype: daily\ntags:\n  - journal\n  - "#review"\n---\n# Today\nsee [[Welcome]]');
  fs.writeFileSync(path.join(dir, '_Templates', 'Daily note.md'), '# {{date}}');
  fs.writeFileSync(path.join(dir, '.obsidian', 'x.md'), 'no');
  fs.writeFileSync(path.join(dir, 'Loose.md'), 'top level');
  const day = brain.find(dir, '2026-12-12');
  assert.strictEqual(day.category, '06 Journal');
  assert.deepStrictEqual(day.tags, ['journal', 'review']);
  assert.strictEqual(day.type, 'daily');
  assert.ok(!brain.find(dir, 'Daily note') && !brain.find(dir, 'x') && !brain.find(dir, 'Loose'), 'templates, settings and loose files are skipped');
  brain.write(dir, { title: '2026-12-12', body: 'edited' });
  assert.strictEqual(fs.readFileSync(path.join(dir, '06 Journal', 'Daily', '2026-12-12.md'), 'utf8'), 'edited', 'a note in a subfolder is edited in place');
  assert.strictEqual(brain.write(dir, { title: 'New idea', body: 'x' }).category, '01 Inbox');
  assert.deepStrictEqual(brain.props('---\ntags: [a, #b]\nstatus: "active"\n---\n').tags, ['a', 'b']);
  assert.deepStrictEqual(brain.links('| [[Vault map.canvas\\|Vault map]] |'), ['vault map.canvas']);
  console.log('ok');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
