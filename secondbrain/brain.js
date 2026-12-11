'use strict';
// The notes: Markdown files in <Documents>/Second Brain/<Category>/<Title>.md.
// Links between notes are written [[Other title]]. Shared by the window and the agent connection.
const fs = require('fs');
const path = require('path');

const STARTER = {
  'Projects/Welcome.md': '# Welcome\n\nThis is your Second Brain: every note is a star, every [[How links work|link]] a line.\n\n- Notes are plain Markdown files in this folder, one folder per category.\n- Claude and Codex can read and write them (see [[Connect your agents]]).\n',
  'Reference notes/How links work.md': '# How links work\n\nWrite [[Welcome]] in any note to connect it to the note called "Welcome". Links show as lines on the map.\n',
  'Reference notes/Connect your agents.md': '# Connect your agents\n\nClaude Code and Codex connect with `SecondBrain.exe --mcp`. They get four tools: list_notes, search_notes, read_note, write_note.\n\nSee [[Welcome]].\n',
  'Plans/Ideas.md': '# Ideas\n\nWrite plans here. Link them to [[Welcome]].\n',
  'Decisions/Decisions log.md': '# Decisions log\n\nOne line per decision, newest first.\n',
};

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
  for (const m of String(body).matchAll(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g)) out.add(m[1].trim().toLowerCase());
  return [...out];
}

// All notes: title, category, text, links, last change.
function load(dir) {
  ensure(dir);
  const notes = [];
  for (const cat of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!cat.isDirectory() || cat.name.startsWith('.')) continue;
    for (const f of fs.readdirSync(path.join(dir, cat.name))) {
      if (!f.toLowerCase().endsWith('.md')) continue;
      const file = path.join(dir, cat.name, f);
      const body = fs.readFileSync(file, 'utf8');
      notes.push({ title: f.slice(0, -3), category: cat.name, body, links: links(body), mtime: fs.statSync(file).mtimeMs });
    }
  }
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
  const cat = category ? safeName(category) : old ? old.category : 'Reference notes';
  const file = path.join(dir, cat, name + '.md');
  if (path.relative(dir, file).startsWith('..')) throw new Error('Outside the Second Brain folder');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, String(body == null ? '' : body));
  if (old && old.category !== cat) fs.rmSync(path.join(dir, old.category, old.title + '.md'), { force: true });
  return { title: name, category: cat, file };
}

module.exports = { root, load, find, search, write, links, safeName };
