// Web access: keeps a Cloudflare tunnel to the password-protected port open and publishes its current address for the website.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const EXE = fileURLToPath(new URL('./tunnel/cloudflared.exe', import.meta.url));
let child, address = '';
export const webHost = () => address && new URL(address).host;
export const stopTunnel = () => child?.kill();

const ok = (url) => fetch(url, { signal: AbortSignal.timeout(8000) }).then((r) => r.ok, () => false);
// Asks public DNS directly: looking the name up too early makes Windows remember "not found" for minutes.
const listed = (host) => fetch(`https://cloudflare-dns.com/dns-query?name=${host}&type=A`, { headers: { Accept: 'application/dns-json' }, signal: AbortSignal.timeout(8000) })
  .then((r) => r.json()).then((j) => !!j.Answer?.length, () => false);

function publish(gist, url) { // the website reads the address from this gist
  return new Promise((done) => {
    const p = spawn('gh', ['api', '--method', 'PATCH', '--silent', 'gists/' + gist, '-f', `files[arachne.json][content]=${JSON.stringify({ url })}`], { stdio: 'ignore', windowsHide: true });
    p.once('error', () => done(false)); p.once('exit', (c) => done(c === 0));
  });
}

async function once(port, gist) { // one tunnel, from start until it stops answering
  let log = '', url;
  const mine = child = spawn(EXE, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  mine.once('error', () => {});
  mine.stderr.on('data', (d) => { if (!url) { log = (log + d).slice(-8000); url = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/.exec(log)?.[0]; } });
  const alive = () => mine.exitCode === null && mine.signalCode === null && mine.pid;
  try {
    for (let i = 0; i < 60 && !url && alive(); i++) await sleep(500);
    if (!url) return false;
    // Cloudflare lists a name within about two minutes or never, so after four a new tunnel has the better chance.
    let found = false;
    for (let i = 0; i < 240 && alive() && !(found = await listed(new URL(url).host)); i++) await sleep(1000);
    if (!found) return false;
    address = url;
    let published = false, misses = 0;
    while (alive() && misses < (published ? 4 : 24)) { // two minutes without an answer
      if (await ok(url + '/up')) { misses = 0; published ||= !gist || await publish(gist, url); } else if (await listed('cloudflare.com')) misses++; // only counts while this PC is online
      await sleep(published ? 30000 : 5000);
    }
    return published;
  } finally { address = ''; mine.kill(); }
}

export async function keepTunnel(port, gist) {
  if (!fs.existsSync(EXE)) return;
  for (let wait = 5000; ; wait = Math.min(wait * 2, 300000)) {
    if (await once(port, gist).catch(() => false)) wait = 5000;
    await sleep(wait);
  }
}
