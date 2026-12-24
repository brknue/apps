'use strict';
// Streams a file to disk with progress. Gives back its SHA-256; the file only gets its real
// name through finish(), after the caller has checked it.
const fs = require('fs');
const crypto = require('crypto');
const { once } = require('events');

async function save(res, file, size, onProgress) {
  const total = Number(res.headers.get('content-length')) || size || 0;
  const part = file + '.part';
  const hash = crypto.createHash('sha256');
  const out = fs.createWriteStream(part);
  let failed = null;
  out.on('error', (e) => { failed = e; });
  let got = 0, last = 0;
  try {
    for await (const chunk of res.body) {
      if (failed) throw failed;
      hash.update(chunk);
      if (!out.write(chunk)) await once(out, 'drain'); // throws when the disk is full
      got += chunk.length;
      if (Date.now() - last > 250) { last = Date.now(); onProgress({ received: got, total }); }
    }
    await new Promise((r) => { out.once('error', r); out.end(r); });
    if (failed) throw failed;
    if (total && got !== total) throw new Error('The download stopped early. Try again.');
  } catch (e) {
    out.destroy();
    fs.rmSync(part, { force: true });
    throw e;
  }
  onProgress({ received: got, total });
  return { sha256: hash.digest('hex'), part, finish: () => { fs.renameSync(part, file); return file; }, drop: () => fs.rmSync(part, { force: true }) };
}

module.exports = { save };
