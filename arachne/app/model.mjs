// Runs the models on the GPU through OLLM's llama.cpp engine: loaded when needed, unloaded when idle.
// Arachne 4B is the quick one and reads photos, Arachne 9B thinks further ahead. Only one fits on the card at a time.
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const OLLM = path.join(process.env.APPDATA || os.homedir(), 'OLLM');
const key = randomBytes(24).toString('hex'); // keeps other programs and web pages off the model's port
let llama, ready, base, big = false, users = 0, leaving;

export function modelFiles(dir) { // a download is complete when every numbered part is there
  let names; try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.gguf')).sort(); } catch { return null; }
  const eyes = names.find((n) => n.startsWith('mmproj')), model = names.find((n) => !n.startsWith('mmproj')), parts = +/-00001-of-(\d+)\.gguf$/.exec(model || '')?.[1] || 0;
  if (!model || names.filter((n) => /-\d{5}-of-\d{5}\.gguf$/.test(n)).length < parts) return null;
  return { model: path.join(dir, model), eyes: eyes && path.join(dir, eyes) };
}
const small = () => modelFiles(path.join(OLLM, 'models', 'arachne-4b')), large = () => modelFiles(path.join(OLLM, 'models', 'arachne-9b'));
function guesses(file) { // files with this extra layer guess the next words, which makes writing about 1.7 times as fast
  const fd = fs.openSync(file), head = Buffer.alloc(65536);
  try { fs.readSync(fd, head, 0, head.length, 0); return head.includes('.nextn_predict_layers'); } finally { fs.closeSync(fd); }
}

function engineFile() {
  const dir = path.join(OLLM, 'engines');
  const kind = (n) => ['cuda', 'vulkan', 'cpu'].findIndex((k) => n.includes(k));
  return fs.readdirSync(dir).filter((n) => kind(n) >= 0 && fs.existsSync(path.join(dir, n, 'llama-server.exe')))
    .sort((a, b) => kind(a) - kind(b) || parseInt(b.slice(1)) - parseInt(a.slice(1))).map((n) => path.join(dir, n, 'llama-server.exe'))[0];
}
const freePort = () => new Promise((ok, no) => { const s = net.createServer().once('error', no).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

async function start() {
  const files = big ? large() || small() : small() || large();
  if (!files) throw new Error('The Arachne model is not in OLLM yet. Open OLLM, go to Models and download Arachne 4B.');
  await leaving; // the card must be empty first, or the next model ends up partly on the slow processor
  const exe = engineFile();
  if (!exe) throw new Error('OLLM has no engine installed. Open OLLM once so it can set one up.');
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  const child = llama = spawn(exe, ['-m', files.model, ...(files.eyes ? ['--mmproj', files.eyes] : []), ...(guesses(files.model) ? ['--spec-type', 'draft-mtp', '--spec-draft-n-max', '3'] : []), '--host', '127.0.0.1', '--port', String(port), '-c', '24576', '-np', '2', '--kv-unified', '-ctk', 'q8_0', '-ctv', 'q8_0', '--fit-target', '512', '--cache-ram', '0', '--jinja', '--no-webui'], // the compact cache and the margin keep the 9B on an 8 GB card while other programs draw: 120 instead of 10 to 100 tokens a second
    { stdio: 'ignore', windowsHide: true, env: { ...process.env, LLAMA_API_KEY: key } });
  let dead = false;
  const gone = new Promise((_, no) => { child.once('error', no); child.once('exit', (c) => { dead = true; if (llama === child) llama = ready = undefined; no(new Error(`The model stopped (code ${c}). Close other GPU-heavy apps and try again.`)); }); });
  gone.catch(() => {});
  const up = async () => { while (!dead && !(await fetch(base + '/health').then((r) => r.ok, () => false))) await new Promise((r) => setTimeout(r, 100)); };
  await Promise.race([up(), gone]);
}
export const wake = () => (ready ??= start().catch((e) => { ready = undefined; throw e; }));
// Chooses the model for the next search and loads it. While another search runs, that one keeps its model and the new one shares it.
export function prefer(wantBig) { if (!users && big !== wantBig && large() && small()) { rest(); big = wantBig; } return wake(); }
export async function claim(wantBig, photo) { // returns the function that ends the claim
  while (photo && users && big) await new Promise((r) => setTimeout(r, 300)); // the large model cannot see
  prefer(wantBig).catch(() => {}); users++; // ask reports the problem
  return () => { users--; };
}
export function rest() { // gives the GPU back
  const child = llama; llama = ready = undefined;
  if (child) { leaving = new Promise((gone) => child.once('exit', gone)); child.kill(); }
}
export const canSee = () => !!small()?.eyes;

// Left alone, the model spends its thoughts on repeating the task. Starting them for it gets to the facts at once.
const THOUGHTS = 'Short notes, no quotes. What the question needs, step by step, with the facts from the sources and what follows from them:\n1.';

// Windows ends the engine when memory runs out. It is then started again and the step repeated, unless part of the answer is already on the screen.
export async function ask(content, options) {
  await wake(); const used = llama;
  let wrote = false; const onText = (t) => { wrote = true; return options.onText?.(t); };
  try { return await answer(content, { ...options, onText }); } catch (e) {
    if (options.signal?.aborted || !(e instanceof TypeError)) throw e; // fetch reports a lost connection as a TypeError
    if (llama === used) rest(); // another search may have started it again already
    if (wrote) throw new Error('The model stopped in the middle of the answer. Close other big programs and try again.');
    return answer(content, options);
  }
}

// think: how many tokens the model may use to reason before it answers, for plain text only. onText returns true when it has read enough.
async function answer(content, { max, schema, think = 0, onText = () => {}, signal }) {
  await wake();
  const post = (route, body) => fetch(base + route, { method: 'POST', signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify(body) });
  const messages = [{ role: 'user', content }], temperature = 0.2; let r;
  if (think) {
    r = await post('/apply-template', { messages, chat_template_kwargs: { enable_thinking: true } });
    const prompt = r.ok && (await r.json()).prompt + THOUGHTS; if (r.ok) r = await post('/completion', { prompt, n_predict: think, temperature, stop: ['</think>'] });
    if (r.ok) r = await post('/completion', { prompt: prompt + (await r.json()).content.trimEnd() + '\n</think>\n\n', n_predict: max, temperature, stream: true });
  } else {
    r = await post('/v1/chat/completions', { messages, stream: true, max_tokens: max, temperature, chat_template_kwargs: { enable_thinking: false }, ...(schema && { response_format: { type: 'json_schema', json_schema: { name: 'reply', schema } } }) });
  }
  if (!r.ok) throw new Error('The model answered with an error: ' + (await r.text()).slice(0, 200));
  let text = '', buf = '';
  for await (const part of r.body.pipeThrough(new TextDecoderStream())) {
    const lines = (buf + part).split('\n'); buf = lines.pop();
    for (const l of lines) {
      if (!l.startsWith('data: {')) continue;
      const part = JSON.parse(l.slice(6)), t = part.content ?? part.choices?.[0]?.delta?.content;
      if (t) { text += t; if (onText(t)) return text; } // leaving the loop closes the connection, which stops the model
    }
  }
  return text;
}
