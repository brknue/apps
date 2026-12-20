'use strict';
// "Ask my notes": finds the notes that match a question and asks OLLM's local API (opt-in in OLLM:
// Settings > Local API) to answer from them. Runs in the main process: OLLM refuses requests from
// web pages (Origin header). Everything stays on 127.0.0.1.
const brain = require('./brain');

const STOP = new Set('a an and are as at be by can do does for from how i in is it me my of on or the to was what when where which who why with you your'.split(' '));

// question -> keywords -> best notes (falls back to single words if all words together match nothing)
function context(dir, question, limit = 6, maxChars = 12000) {
  const words = String(question || '').toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [];
  const keys = words.filter((w) => !STOP.has(w));
  let hits = brain.search(dir, keys.join(' '), limit);
  if (!hits.length) {
    const seen = new Map();
    for (const w of keys) for (const n of brain.search(dir, w, limit)) seen.set(n.title, { n, s: (seen.get(n.title) || { s: 0 }).s + 1 });
    hits = [...seen.values()].sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.n);
  }
  let left = maxChars;
  return hits.map((n) => { const body = n.body.slice(0, Math.max(0, Math.min(3000, left))); left -= body.length; return { title: n.title, body }; }).filter((n) => n.body);
}

function messages(question, notes) {
  const ctx = notes.map((n) => `### ${n.title}\n${n.body}`).join('\n\n');
  return [
    { role: 'system', content: 'Answer the question only from the notes below. Name the notes you used as [[Title]]. If the notes do not contain the answer, say so.\n\n' + (ctx || '(no matching notes)') },
    { role: 'user', content: String(question) },
  ];
}

async function ask(dir, question, { port, key, model = 'auto' }) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || !key) throw new Error('Set the OLLM port and key first (OLLM: Settings > Local API).');
  const notes = context(dir, question);
  let r;
  try {
    r = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ model, messages: messages(question, notes), temperature: 0.2 }), signal: AbortSignal.timeout(180000),
    });
  } catch { throw new Error('OLLM is not reachable on port ' + port + '. Start OLLM and turn on its Local API.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || 'OLLM answered ' + r.status);
  return { answer: (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '', sources: notes.map((n) => n.title) };
}

module.exports = { ask, context, messages };
