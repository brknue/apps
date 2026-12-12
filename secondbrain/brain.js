'use strict';
// The notes: Markdown files in <Documents>/Second Brain/<Category>/[subfolders/]<Title>.md.
// The folder is also an Obsidian vault: the top folder is the category, deeper folders just group
// notes, folders starting with "." or "_" (settings, templates) are skipped, and the YAML
// properties block at the top is read for tags. Links between notes are written [[Other title]].
// Shared by the window and the agent connection.
const fs = require('fs');
const path = require('path');

const STARTER = {
  '00 Home/Welcome.md': '# Welcome\n\nThis is your Second Brain: every note is a star, every [[How links work|link]] a line.\n\n- Notes are plain Markdown files in this folder, one folder per category. It also opens as an Obsidian vault.\n- Claude and Codex can read and write them (see [[Connect your agents]]).\n',
  '04 Resources/How links work.md': '# How links work\n\nWrite [[Welcome]] in any note to connect it to the note called "Welcome". Links show as lines on the map.\n',
  '04 Resources/Connect your agents.md': '# Connect your agents\n\nClaude Code and Codex connect over MCP: run SecondBrain.exe with ELECTRON_RUN_AS_NODE=1 and resources\\app.asar.unpacked\\mcp-cli.js. They get four tools: list_notes, search_notes, read_note, write_note.\n\nSee [[Welcome]].\n',
  '01 Inbox/Ideas.md': '# Ideas\n\nWrite plans here. Link them to [[Welcome]].\n',
  '00 Home/Decisions log.md': '# Decisions log\n\nOne line per decision, newest first.\n',
};

const DEFAULT_CATEGORY = '01 Inbox'; // new notes from agents land in the inbox, to be sorted later

function root(documents) { return path.join(documents, 'Second Brain'); }

// "a/b:c?" -> "a b c": a title is always one safe file name inside its category folder
function safeName(s) {
  const t = String(s || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').split(/\s+/).filter((w) => w && !/^\.+$/.test(w)).join(' ').replace(/^\.+/, '').slice(0, 120).trim();
  if (!t) throw new Error('A title is needed');
  return t;
}

function ensure(dir) {
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) return; // only a missing or empty folder gets the starter notes
  for (const [rel, body] of Object.entries(STARTER)) {
    const f = path.join(dir, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, body);
  }
}

function links(body) {
  const out = new Set();
  for (const m of String(body).matchAll(/\[\[([^\]|#\\]+)\\?(?:[|#][^\]]*)?\]\]/g)) out.add(m[1].trim().toLowerCase()); // [[a\|b]]: the \ escapes | inside tables
  return [...out];
}

// "---\ntags: [a, b]\n---\n# Title" -> { tags: ['a', 'b'], type, status }; only the simple YAML Obsidian writes
const tag = (t) => t.trim().replace(/^["']|["']$/g, '').replace(/^#/, '');
function props(body) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(body);
  const out = { tags: [] };
  if (!m) return out;
  let key = null;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line), item = /^\s+-\s+(.*)$/.exec(line);
    if (kv) {
      key = kv[1].toLowerCase(); const v = kv[2].trim();
      if (key === 'tags') out.tags = v.replace(/^\[|\]$/g, '').split(',').map(tag).filter(Boolean);
      else if (v) out[key] = v.replace(/^["']|["']$/g, '');
    } else if (item && key === 'tags') out.tags.push(tag(item[1]));
  }
  return out;
}

const MAX_DEPTH = 4;
// All notes: title, category, text, links, tags, last change, file (relative to the folder).
function load(dir) {
  ensure(dir);
  const notes = [];
  const walk = (rel, cat, depth) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      if (/^[._]/.test(e.name)) continue;
      const r = path.join(rel, e.name);
      if (e.isDirectory()) { if (depth < MAX_DEPTH) walk(r, cat || e.name, depth + 1); continue; }
      if (!cat || !e.name.toLowerCase().endsWith('.md')) continue; // loose files at the top stay out of the map
      const file = path.join(dir, r);
      const body = fs.readFileSync(file, 'utf8'), p = props(body);
      notes.push({ title: e.name.slice(0, -3), category: cat, body, links: links(body), tags: p.tags, type: p.type || '', mtime: fs.statSync(file).mtimeMs, file: r });
    }
  };
  walk('', null, 0);
  return notes;
}

function find(dir, title) {
  const t = String(title || '').trim().toLowerCase();
  return load(dir).find((n) => n.title.toLowerCase() === t) || null;
}

function search(dir, query, limit = 20) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  return load(dir)
    .map((n) => {
      const hay = (n.title + '\n' + n.body).toLowerCase();
      const score = words.reduce((s, w) => s + (n.title.toLowerCase().includes(w) ? 3 : 0) + (hay.includes(w) ? 1 : 0), 0);
      return { n, score: words.every((w) => hay.includes(w)) ? score : 0 };
    })
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.n);
}

// Create or replace a note. An existing title keeps its folder unless a category is given.
function write(dir, { title, body, category }) {
  ensure(dir);
  const name = safeName(title);
  const old = find(dir, name);
  const cat = category ? safeName(category) : old ? old.category : DEFAULT_CATEGORY;
  // an existing note stays where it is (also in a subfolder) unless it moves to another category
  const file = old && old.category === cat ? path.join(dir, old.file) : path.join(dir, cat, name + '.md');
  if (path.relative(dir, file).startsWith('..')) throw new Error('Outside the Second Brain folder');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, String(body == null ? '' : body));
  if (old && old.category !== cat) fs.rmSync(path.join(dir, old.file), { force: true });
  return { title: name, category: cat, file };
}

module.exports = { root, load, find, search, write, links, safeName, props };
