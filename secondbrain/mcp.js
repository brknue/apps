'use strict';
// The Second Brain as an MCP server over stdio (JSON-RPC, one message
// per line), so Claude Code and Codex can list, search, read and write notes.
const brain = require('./brain');

const TOOLS = [
  { name: 'list_notes', description: 'List every note in the Second Brain (title, category, links), optionally only one category.',
    inputSchema: { type: 'object', properties: { category: { type: 'string' } } } },
  { name: 'search_notes', description: 'Find notes whose title or text contain all the words of the query.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'read_note', description: 'Read one note in full, by its exact title.',
    inputSchema: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] } },
  { name: 'write_note', description: 'Create or replace a note (Markdown). Link other notes with [[Title]]. Categories are the top folders of the vault (PARA): 00 Home, 01 Inbox (default), 02 Projects, 03 Areas, 04 Resources, 05 Notes, 06 Journal, 07 Archive. An existing note keeps its folder unless a category is given.',
    inputSchema: { type: 'object', properties: { title: { type: 'string' }, body: { type: 'string' }, category: { type: 'string' } }, required: ['title', 'body'] } },
];

function call(dir, name, a = {}) {
  if (name === 'list_notes') {
    return brain.load(dir).filter((n) => !a.category || n.category.toLowerCase() === String(a.category).toLowerCase())
      .map((n) => `${n.category} / ${n.title}${n.links.length ? '  -> ' + n.links.join(', ') : ''}`).join('\n') || 'No notes.';
  }
  if (name === 'search_notes') {
    return brain.search(dir, a.query).map((n) => `${n.category} / ${n.title}: ${n.body.replace(/\s+/g, ' ').slice(0, 160)}`).join('\n') || 'Nothing found.';
  }
  if (name === 'read_note') {
    const n = brain.find(dir, a.title);
    if (!n) throw new Error('No note called "' + a.title + '". Use search_notes or list_notes.');
    return `# ${n.title}\nCategory: ${n.category}\n\n${n.body}`;
  }
  if (name === 'write_note') {
    const r = brain.write(dir, a);
    return `Saved "${r.title}" in ${r.category}.`;
  }
  throw new Error('Unknown tool ' + name);
}

function handle(dir, msg) {
  const { id, method, params } = msg;
  if (method === 'initialize') {
    return { protocolVersion: (params && params.protocolVersion) || '2025-06-18', capabilities: { tools: {} },
      serverInfo: { name: 'second-brain', version: require('./package.json').version } };
  }
  if (method === 'tools/list') return { tools: TOOLS };
  if (method === 'tools/call') {
    try { return { content: [{ type: 'text', text: call(dir, params.name, params.arguments) }] }; }
    catch (e) { return { content: [{ type: 'text', text: e.message }], isError: true }; }
  }
  if (method === 'ping') return {};
  if (id === undefined) return undefined; // a notification: no answer
  throw Object.assign(new Error('Method not found: ' + method), { code: -32601 });
}

function serve(dir, input = process.stdin, output = process.stdout) {
  let buf = '';
  input.setEncoding('utf8');
  input.on('data', (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { output.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n'); continue; }
      let reply;
      try { const result = handle(dir, msg); if (result === undefined) continue; reply = { jsonrpc: '2.0', id: msg.id, result }; }
      catch (e) { reply = { jsonrpc: '2.0', id: msg.id, error: { code: e.code || -32603, message: e.message } }; }
      output.write(JSON.stringify(reply) + '\n');
    }
  });
  input.on('end', () => output.write('', () => process.exit(0))); // let pending replies flush first
}

module.exports = { serve, handle, TOOLS };
