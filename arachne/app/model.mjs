// Runs the model on the GPU through OLLM's llama.cpp engine: loaded when needed, unloaded when idle.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const OLLM = path.join(process.env.APPDATA, 'OLLM'), DIR = path.join(OLLM, 'models', 'arachne-4b');
const MODEL = path.join(DIR, 'Arachne-4B-Q4_K_M.gguf'), EYES = path.join(DIR, 'mmproj-Arachne-4B-Q8_0.gguf'); // EYES reads photos
const key = randomBytes(24).toString('hex'); // keeps other programs and web pages off the model's port
let llama, ready, base;

function engineFile() {
  const dir = path.join(OLLM, 'engines');
  const kind = (n) => ['cuda', 'vulkan', 'cpu'].findIndex((k) => n.includes(k));
  return fs.readdirSync(dir).filter((n) => kind(n) >= 0 && fs.existsSync(path.join(dir, n, 'llama-server.exe')))
    .sort((a, b) => kind(a) - kind(b) || parseInt(b.slice(1)) - parseInt(a.slice(1))).map((n) => path.join(dir, n, 'llama-server.exe'))[0];
}
const freePort = () => new Promise((ok, no) => { const s = net.createServer().once('error', no).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

async function start() {
  if (!fs.existsSync(MODEL)) throw new Error('The Arachne model file is missing from OLLM. Build it again with build-model.py.');
  const exe = engineFile();
  if (!exe) throw new Error('OLLM has no engine installed. Open OLLM once so it can set one up.');
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  const child = llama = spawn(exe, ['-m', MODEL, ...(fs.existsSync(EYES) ? ['--mmproj', EYES] : []), '--host', '127.0.0.1', '--port', String(port), '-c', '16384', '-np', '1', '--fit-target', '256', '--jinja', '--no-webui'],
    { stdio: 'ignore', windowsHide: true, env: { ...process.env, LLAMA_API_KEY: key } });
  let dead = false;
  const gone = new Promise((_, no) => { child.once('error', no); child.once('exit', (c) => { dead = true; if (llama === child) llama = ready = undefined; no(new Error(`The model stopped (code ${c}). Close other GPU-heavy apps and try again.`)); }); });
  gone.catch(() => {});
  const up = async () => { while (!dead && !(await fetch(base + '/health').then((r) => r.ok, () => false))) await new Promise((r) => setTimeout(r, 100)); };
  await Promise.race([up(), gone]);
}
export const wake = () => (ready ??= start().catch((e) => { ready = undefined; throw e; }));
export function rest() { const child = llama; llama = ready = undefined; child?.kill(); } // gives the GPU back
export const canSee = () => fs.existsSync(EYES);

export async function ask(content, { max, schema, onText = () => {}, signal }) {
  await wake();
  const r = await fetch(base + '/v1/chat/completions', {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({
      messages: [{ role: 'user', content }], stream: true, max_tokens: max, temperature: 0.2, chat_template_kwargs: { enable_thinking: false },
      ...(schema && { response_format: { type: 'json_schema', json_schema: { name: 'reply', schema } } }),
    }),
  });
  if (!r.ok) throw new Error('The model answered with an error: ' + (await r.text()).slice(0, 200));
  let text = '', buf = '';
  for await (const part of r.body.pipeThrough(new TextDecoderStream())) {
    const lines = (buf + part).split('\n'); buf = lines.pop();
    for (const l of lines) {
      if (!l.startsWith('data: {')) continue;
      const t = JSON.parse(l.slice(6)).choices?.[0]?.delta?.content;
      if (t) { text += t; onText(t); }
    }
  }
  return text;
}
