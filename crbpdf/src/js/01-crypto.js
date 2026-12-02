'use strict';
/* PDF Standard Security Handler — decrypt (RC4 40/128, AES-128, AES-256 R5/R6) and encrypt (AES-256, R6).
   Pure JavaScript AES/MD5/RC4; SHA-2 via the browser's built-in WebCrypto. All local. */
var Sec = CRB.Sec = (function () {
  /* ---------- MD5 ---------- */
  function md5(bytes) {
    var K = [], S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
    for (var i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
    var len = bytes.length, nBlocks = ((len + 8) >> 6) + 1, buf = new Uint8Array(nBlocks * 64);
    buf.set(bytes); buf[len] = 0x80;
    var bitLen = len * 8; buf[nBlocks * 64 - 8] = bitLen & 255; buf[nBlocks * 64 - 7] = (bitLen >>> 8) & 255; buf[nBlocks * 64 - 6] = (bitLen >>> 16) & 255; buf[nBlocks * 64 - 5] = (bitLen >>> 24) & 255;
    buf[nBlocks * 64 - 4] = Math.floor(len / 536870912) & 255;
    var a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476, M = new Int32Array(16);
    for (var blk = 0; blk < nBlocks; blk++) {
      for (var j = 0; j < 16; j++) { var o = blk * 64 + j * 4; M[j] = buf[o] | (buf[o + 1] << 8) | (buf[o + 2] << 16) | (buf[o + 3] << 24); }
      var A = a0, B = b0, C = c0, D = d0;
      for (var t = 0; t < 64; t++) {
        var F, g;
        if (t < 16) { F = (B & C) | (~B & D); g = t; }
        else if (t < 32) { F = (D & B) | (~D & C); g = (5 * t + 1) & 15; }
        else if (t < 48) { F = B ^ C ^ D; g = (3 * t + 5) & 15; }
        else { F = C ^ (B | ~D); g = (7 * t) & 15; }
        F = (F + A + K[t] + M[g]) | 0; A = D; D = C; C = B;
        B = (B + ((F << S[t]) | (F >>> (32 - S[t])))) | 0;
      }
      a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
    }
    var out = new Uint8Array(16);
    [a0, b0, c0, d0].forEach(function (v, k) { out[k * 4] = v & 255; out[k * 4 + 1] = (v >>> 8) & 255; out[k * 4 + 2] = (v >>> 16) & 255; out[k * 4 + 3] = (v >>> 24) & 255; });
    return out;
  }
  /* ---------- RC4 ---------- */
  function rc4(key, data) {
    var s = new Uint8Array(256), i, j = 0, t;
    for (i = 0; i < 256; i++) s[i] = i;
    for (i = 0; i < 256; i++) { j = (j + s[i] + key[i % key.length]) & 255; t = s[i]; s[i] = s[j]; s[j] = t; }
    var out = new Uint8Array(data.length); i = 0; j = 0;
    for (var k = 0; k < data.length; k++) { i = (i + 1) & 255; j = (j + s[i]) & 255; t = s[i]; s[i] = s[j]; s[j] = t; out[k] = data[k] ^ s[(s[i] + s[j]) & 255]; }
    return out;
  }
  /* ---------- AES (128/256) ---------- */
  var SB = new Uint8Array(256), ISB = new Uint8Array(256);
  (function () {
    var p = 1, q = 1;
    function rotl(x, s) { return ((x << s) | (x >>> (8 - s))) & 255; }
    do {
      p = (p ^ (p << 1) ^ (p & 0x80 ? 0x1B : 0)) & 255;
      q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 0x80) q ^= 0x09;
      SB[p] = (q ^ rotl(q, 1) ^ rotl(q, 2) ^ rotl(q, 3) ^ rotl(q, 4) ^ 0x63) & 255;
    } while (p !== 1);
    SB[0] = 0x63;
    for (var i = 0; i < 256; i++) ISB[SB[i]] = i;
  })();
  function xt(a) { return ((a << 1) ^ (a & 0x80 ? 0x1B : 0)) & 255; }
  function gm(a, b) { var r = 0; while (b) { if (b & 1) r ^= a; a = xt(a); b >>= 1; } return r; }
  var M2 = new Uint8Array(256), M3 = new Uint8Array(256), M9 = new Uint8Array(256), M11 = new Uint8Array(256), M13 = new Uint8Array(256), M14 = new Uint8Array(256);
  for (var ii = 0; ii < 256; ii++) { M2[ii] = gm(ii, 2); M3[ii] = gm(ii, 3); M9[ii] = gm(ii, 9); M11[ii] = gm(ii, 11); M13[ii] = gm(ii, 13); M14[ii] = gm(ii, 14); }
  function expandKey(key) {
    var Nk = key.length / 4, Nr = Nk + 6, w = new Uint8Array(16 * (Nr + 1)), rcon = 1, t = new Uint8Array(4);
    w.set(key);
    for (var i = Nk; i < 4 * (Nr + 1); i++) {
      for (var k = 0; k < 4; k++) t[k] = w[(i - 1) * 4 + k];
      if (i % Nk === 0) { var t0 = t[0]; t[0] = SB[t[1]] ^ rcon; t[1] = SB[t[2]]; t[2] = SB[t[3]]; t[3] = SB[t0]; rcon = xt(rcon); }
      else if (Nk > 6 && i % Nk === 4) { for (k = 0; k < 4; k++) t[k] = SB[t[k]]; }
      for (k = 0; k < 4; k++) w[i * 4 + k] = w[(i - Nk) * 4 + k] ^ t[k];
    }
    return { w: w, Nr: Nr };
  }
  function encBlock(ks, s) {
    var w = ks.w, Nr = ks.Nr, i, c, a0, a1, a2, a3, t = new Uint8Array(16);
    for (i = 0; i < 16; i++) s[i] ^= w[i];
    for (var r = 1; r <= Nr; r++) {
      for (i = 0; i < 16; i++) t[i] = SB[s[i]];
      for (c = 0; c < 4; c++) for (var row = 0; row < 4; row++) s[row + 4 * c] = t[row + 4 * ((c + row) & 3)];
      if (r < Nr) for (c = 0; c < 4; c++) {
        a0 = s[4 * c]; a1 = s[4 * c + 1]; a2 = s[4 * c + 2]; a3 = s[4 * c + 3];
        s[4 * c] = M2[a0] ^ M3[a1] ^ a2 ^ a3; s[4 * c + 1] = a0 ^ M2[a1] ^ M3[a2] ^ a3;
        s[4 * c + 2] = a0 ^ a1 ^ M2[a2] ^ M3[a3]; s[4 * c + 3] = M3[a0] ^ a1 ^ a2 ^ M2[a3];
      }
      for (i = 0; i < 16; i++) s[i] ^= w[r * 16 + i];
    }
    return s;
  }
  function decBlock(ks, s) {
    var w = ks.w, Nr = ks.Nr, i, c, a0, a1, a2, a3, t = new Uint8Array(16);
    for (i = 0; i < 16; i++) s[i] ^= w[Nr * 16 + i];
    for (var r = Nr - 1; r >= 0; r--) {
      for (c = 0; c < 4; c++) for (var row = 0; row < 4; row++) t[row + 4 * ((c + row) & 3)] = s[row + 4 * c];
      for (i = 0; i < 16; i++) s[i] = ISB[t[i]] ^ w[r * 16 + i];
      if (r > 0) for (c = 0; c < 4; c++) {
        a0 = s[4 * c]; a1 = s[4 * c + 1]; a2 = s[4 * c + 2]; a3 = s[4 * c + 3];
        s[4 * c] = M14[a0] ^ M11[a1] ^ M13[a2] ^ M9[a3]; s[4 * c + 1] = M9[a0] ^ M14[a1] ^ M11[a2] ^ M13[a3];
        s[4 * c + 2] = M13[a0] ^ M9[a1] ^ M14[a2] ^ M11[a3]; s[4 * c + 3] = M11[a0] ^ M13[a1] ^ M9[a2] ^ M14[a3];
      }
    }
    return s;
  }
  function cbcEncrypt(key, iv, data, padIt) {
    var ks = expandKey(key), n = data.length, padN = padIt ? 16 - (n % 16) : 0;
    if (!padIt && n % 16) throw new Error('AES block size');
    var src = new Uint8Array(n + padN); src.set(data); for (var p = n; p < src.length; p++) src[p] = padN;
    var out = new Uint8Array(src.length), prev = iv.slice(0, 16), blk = new Uint8Array(16);
    for (var o = 0; o < src.length; o += 16) {
      for (var i = 0; i < 16; i++) blk[i] = src[o + i] ^ prev[i];
      encBlock(ks, blk); out.set(blk, o); prev = blk.slice();
    }
    return out;
  }
  function cbcDecrypt(key, iv, data, unpad) {
    var ks = expandKey(key), n = data.length - (data.length % 16), out = new Uint8Array(n), prev = iv.slice(0, 16), blk = new Uint8Array(16);
    for (var o = 0; o < n; o += 16) {
      for (var i = 0; i < 16; i++) blk[i] = data[o + i];
      var cur = blk.slice(); decBlock(ks, blk);
      for (i = 0; i < 16; i++) out[o + i] = blk[i] ^ prev[i];
      prev = cur;
    }
    if (unpad && n) {
      var pv = out[n - 1];
      if (pv >= 1 && pv <= 16) { var ok = true; for (var k = n - pv; k < n; k++) if (out[k] !== pv) { ok = false; break; } if (ok) return out.subarray(0, n - pv); }
    }
    return out;
  }
  function aesEncryptPdf(key, data) { var iv = randomBytes(16); return concatBytes([iv, cbcEncrypt(key, iv, data, true)]); }
  function aesDecryptPdf(key, data) { if (data.length < 16) return new Uint8Array(0); return cbcDecrypt(key, data.subarray(0, 16), data.subarray(16), true); }
  function ecbEncrypt(key, block) { return encBlock(expandKey(key), block.slice(0, 16)); }

  async function sha(alg, bytes) {
    if (!(window.crypto && crypto.subtle)) throw new Error('This browser blocks the secure hashing needed for AES-256 PDFs. Open CrbPDF over https or in the app.');
    return new Uint8Array(await crypto.subtle.digest(alg, bytes));
  }

  var PADSTR = hexBytes('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A');
  function padPw(pw) { var b = (pw instanceof Uint8Array ? pw : strBytes(latin1(pw))).subarray(0, 32), out = new Uint8Array(32); out.set(b); out.set(PADSTR.subarray(0, 32 - b.length), b.length); return out; }
  function latin1(s) { return s.replace(/[^\x00-\xff]/g, '?'); }
  function utf8pw(pw) { return new TextEncoder().encode(pw).subarray(0, 127); }
  function le32(n) { return new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]); }

  /* Algorithm 2.B (ISO 32000-2) — hash for R6 */
  async function hash6(pw, salt, udata) {
    var K = await sha('SHA-256', concatBytes([pw, salt, udata])), i = 0, E;
    while (true) {
      var unit = concatBytes([pw, K, udata]), K1 = new Uint8Array(unit.length * 64);
      for (var r = 0; r < 64; r++) K1.set(unit, r * unit.length);
      E = cbcEncrypt(K.subarray(0, 16), K.subarray(16, 32), K1, false);
      var sum = 0; for (var j = 0; j < 16; j++) sum += E[j];
      var m = sum % 3;
      K = await sha(m === 0 ? 'SHA-256' : m === 1 ? 'SHA-384' : 'SHA-512', E);
      i++;
      if (i >= 64 && E[E.length - 1] <= i - 32) break;
    }
    return K.subarray(0, 32);
  }
  async function hashRev(R, pw, salt, udata) { return R === 5 ? (await sha('SHA-256', concatBytes([pw, salt, udata]))) : hash6(pw, salt, udata); }

  function eq(a, b, n) { for (var i = 0; i < n; i++) if (a[i] !== b[i]) return false; return true; }

  /* ---- key derivation for decrypting ---- */
  async function fileKey(E, pw) {
    var R = E.R;
    if (R >= 5) {
      var p = utf8pw(pw), U = E.U, O = E.O;
      if (eq(await hashRev(R, p, U.subarray(32, 40), new Uint8Array(0)), U, 32)) {
        var ik = await hashRev(R, p, U.subarray(40, 48), new Uint8Array(0));
        return { key: cbcDecrypt(ik, new Uint8Array(16), E.UE, false), owner: false };
      }
      if (eq(await hashRev(R, p, O.subarray(32, 40), U.subarray(0, 48)), O, 32)) {
        var ok = await hashRev(R, p, O.subarray(40, 48), U.subarray(0, 48));
        return { key: cbcDecrypt(ok, new Uint8Array(16), E.OE, false), owner: true };
      }
      return null;
    }
    var n = R === 2 ? 5 : (E.Length || 40) / 8;
    function keyFromUser(padded) {
      var parts = [padded, E.O.subarray(0, 32), le32(E.P), E.ID0];
      if (R >= 4 && E.EncryptMetadata === false) parts.push(new Uint8Array([255, 255, 255, 255]));
      var k = md5(concatBytes(parts));
      if (R >= 3) for (var i = 0; i < 50; i++) k = md5(k.subarray(0, n));
      return k.subarray(0, n);
    }
    function checkUser(k) {
      if (R === 2) return eq(rc4(k, PADSTR), E.U, 32);
      var x = rc4(k, md5(concatBytes([PADSTR, E.ID0])));
      for (var i = 1; i <= 19; i++) { var kk = k.map(function (b) { return b ^ i; }); x = rc4(kk, x); }
      return eq(x, E.U, 16);
    }
    var k1 = keyFromUser(padPw(pw));
    if (checkUser(k1)) return { key: k1, owner: false };
    // try as owner password -> recover user password
    var ok2 = md5(padPw(pw));
    if (R >= 3) for (var i = 0; i < 50; i++) ok2 = md5(ok2);
    ok2 = ok2.subarray(0, n);
    var up;
    if (R === 2) up = rc4(ok2, E.O.subarray(0, 32));
    else { up = E.O.subarray(0, 32); for (var j = 19; j >= 0; j--) { var kj = ok2.map(function (b) { return b ^ j; }); up = rc4(kj, up); } }
    var k2 = keyFromUser(up);
    if (checkUser(k2)) return { key: k2, owner: true };
    return null;
  }
  function objKey(E, base, num, gen, aes) {
    if (E.R >= 5) return base;
    var parts = [base, new Uint8Array([num & 255, (num >> 8) & 255, (num >> 16) & 255, gen & 255, (gen >> 8) & 255])];
    if (aes) parts.push(strBytes('sAlT'));
    return md5(concatBytes(parts)).subarray(0, Math.min(base.length + 5, 16));
  }

  function bytesOf(o) { return o && o.asBytes ? o.asBytes() : new Uint8Array(0); }
  function nm(n) { return PL.PDFName.of(n); }

  function readEncrypt(ctx) {
    var enc = ctx.lookup(ctx.trailerInfo.Encrypt);
    if (!(enc instanceof PL.PDFDict)) return null;
    var num = function (k, d) { var v = enc.lookup(nm(k)); return v instanceof PL.PDFNumber ? v.asNumber() : d; };
    var filter = enc.lookup(nm('Filter'));
    var E = {
      dict: enc, filter: filter ? filter.asString().replace('/', '') : '', V: num('V', 0), R: num('R', 2), Length: num('Length', 40), P: num('P', -1) | 0,
      O: bytesOf(enc.lookup(nm('O'))), U: bytesOf(enc.lookup(nm('U'))), OE: bytesOf(enc.lookup(nm('OE'))), UE: bytesOf(enc.lookup(nm('UE'))),
      EncryptMetadata: enc.lookup(nm('EncryptMetadata')) !== PL.PDFBool.False
    };
    var id = ctx.lookup(ctx.trailerInfo.ID);
    E.ID0 = id instanceof PL.PDFArray && id.size() ? bytesOf(id.lookup(0)) : new Uint8Array(0);
    E.stm = E.str = E.V >= 5 ? 'AESV3' : 'V2';
    if (E.V === 4 || E.V >= 5) {
      var cf = enc.lookup(nm('CF'));
      var method = function (fname) {
        var f = enc.lookup(nm(fname)); var n = f ? f.asString().replace('/', '') : 'Identity';
        if (n === 'Identity') return 'None';
        var d = cf instanceof PL.PDFDict ? cf.lookup(nm(n)) : null;
        var m = d instanceof PL.PDFDict ? d.lookup(nm('CFM')) : null;
        var len = d instanceof PL.PDFDict ? d.lookup(nm('Length')) : null;
        if (len instanceof PL.PDFNumber && E.V === 4) { var L = len.asNumber(); E.Length = L <= 32 ? L * 8 : L; }
        return m ? m.asString().replace('/', '') : 'None';
      };
      E.stm = method('StmF'); E.str = method('StrF');
    }
    if (E.V === 4 && !E.Length) E.Length = 128;
    return E;
  }

  function decryptWith(method, key, data) {
    if (method === 'None' || method === 'Identity') return data;
    if (method === 'V2') return rc4(key, data);
    return aesDecryptPdf(key, data);
  }

  function walkStrings(obj, fn, ctx, skipSig) {
    if (obj instanceof PL.PDFDict) {
      var isSig = skipSig && (obj.get(nm('ByteRange')) || obj.lookup(nm('Type')) === nm('Sig'));
      obj.entries().forEach(function (e) {
        var k = e[0], v = e[1];
        if (isSig && k === nm('Contents')) return;
        if (v instanceof PL.PDFString || v instanceof PL.PDFHexString) obj.set(k, fn(v));
        else if (v instanceof PL.PDFDict || v instanceof PL.PDFArray) walkStrings(v, fn, ctx, skipSig);
      });
    } else if (obj instanceof PL.PDFArray) {
      for (var i = 0; i < obj.size(); i++) {
        var v = obj.get(i);
        if (v instanceof PL.PDFString || v instanceof PL.PDFHexString) obj.set(i, fn(v));
        else if (v instanceof PL.PDFDict || v instanceof PL.PDFArray) walkStrings(v, fn, ctx, skipSig);
      }
    }
  }

  function isEncryptedBytes(bytes) {
    // quick scan of the trailer area for /Encrypt
    var tail = bytes.length > 4096 ? bytes.subarray(bytes.length - 4096) : bytes;
    var s = ''; for (var i = 0; i < tail.length; i++) s += String.fromCharCode(tail[i]);
    return /\/Encrypt\s/.test(s);
  }

  /* Parse an encrypted PDF and return a decrypted pdf-lib PDFDocument. Throws {code:'PASSWORD'} on a wrong password. */
  async function openEncrypted(bytes, password) {
    var captured = [], lastRef = null;
    var origFor = PL.PDFObjectStreamParser.forStream, origHdr = PL.PDFParser.prototype.parseIndirectObjectHeader;
    PL.PDFParser.prototype.parseIndirectObjectHeader = function () { var r = origHdr.apply(this, arguments); lastRef = r; return r; };
    PL.PDFObjectStreamParser.forStream = function (raw, wait) { captured.push({ raw: raw, ref: lastRef, wait: wait }); return { parseIntoContext: function () { return Promise.resolve([]); } }; };
    var ctx;
    try { ctx = await PL.PDFParser.forBytesWithOptions(bytes, 200, false, false).parseDocument(); }
    finally { PL.PDFObjectStreamParser.forStream = origFor; PL.PDFParser.prototype.parseIndirectObjectHeader = origHdr; }
    var E = readEncrypt(ctx);
    if (!E) { // not actually encrypted: parse object streams normally
      for (var c0 = 0; c0 < captured.length; c0++) await origFor(captured[c0].raw, false).parseIntoContext();
      return { doc: new PL.PDFDocument(ctx, true, false), info: null };
    }
    if (E.filter && E.filter !== 'Standard') throw new Error('This PDF uses a “' + E.filter + '” security handler (certificate / DRM), which can only be opened by the software that created it.');
    var fk = await fileKey(E, password || '');
    if (!fk) { var err = new Error(password ? 'Wrong password.' : 'This PDF needs a password to open.'); err.code = 'PASSWORD'; throw err; }
    var key = fk.key, encRef = ctx.trailerInfo.Encrypt;
    var strFn = function (num, gen) {
      var k = objKey(E, key, num, gen, E.str === 'AESV2');
      return function (s) { return PL.PDFHexString.of(bytesHex(decryptWith(E.str, k, bytesOf(s)))); };
    };
    ctx.enumerateIndirectObjects().forEach(function (pair) {
      var ref = pair[0], obj = pair[1];
      if (encRef instanceof PL.PDFRef && ref === encRef) return;
      if (obj === E.dict) return;
      if (obj instanceof PL.PDFRawStream) {
        var type = obj.dict.lookup(nm('Type'));
        if (type === nm('XRef')) return;
        var skip = (type === nm('Metadata') && !E.EncryptMetadata);
        var filt = obj.dict.lookup(nm('Filter'));
        if (filt === nm('Crypt') || (filt instanceof PL.PDFArray && filt.size() && filt.lookup(0) === nm('Crypt'))) skip = true;
        if (!skip) {
          var k = objKey(E, key, ref.objectNumber, ref.generationNumber, E.stm === 'AESV2');
          var dec = decryptWith(E.stm, k, obj.contents);
          ctx.assign(ref, PL.PDFRawStream.of(obj.dict, dec));
        }
        walkStrings(obj.dict, strFn(ref.objectNumber, ref.generationNumber), ctx, true);
      } else if (obj instanceof PL.PDFDict || obj instanceof PL.PDFArray) {
        walkStrings(obj, strFn(ref.objectNumber, ref.generationNumber), ctx, true);
      } else if (obj instanceof PL.PDFString || obj instanceof PL.PDFHexString) {
        ctx.assign(ref, strFn(ref.objectNumber, ref.generationNumber)(obj));
      }
    });
    for (var c = 0; c < captured.length; c++) {
      var cap = captured[c], r = cap.ref;
      var kk = objKey(E, key, r ? r.objectNumber : 0, r ? r.generationNumber : 0, E.stm === 'AESV2');
      var raw = PL.PDFRawStream.of(cap.raw.dict, decryptWith(E.stm, kk, cap.raw.contents));
      try { await origFor(raw, false).parseIntoContext(); } catch (e) { console.warn('Object stream could not be read', e); }
    }
    delete ctx.trailerInfo.Encrypt;
    if (encRef instanceof PL.PDFRef) ctx.delete(encRef);
    var doc = new PL.PDFDocument(ctx, false, false);
    return { doc: doc, info: { R: E.R, V: E.V, P: E.P, method: E.stm, owner: fk.owner } };
  }

  /* Permission bits */
  var PERM = { print: 4, modify: 8, copy: 16, annotate: 32, fill: 256, access: 512, assemble: 1024, printHigh: 2048 };
  function permValue(p) {
    var v = 0xFFFFF0C0 | 0;
    Object.keys(PERM).forEach(function (k) { if (!p || p[k] !== false) v |= PERM[k]; });
    return v | 0;
  }
  function describePerms(P) {
    var names = { print: 'Printing', modify: 'Changing the document', copy: 'Copying text and images', annotate: 'Comments & annotations', fill: 'Filling forms', access: 'Accessibility extraction', assemble: 'Assembling pages', printHigh: 'High-quality printing' };
    return Object.keys(PERM).map(function (k) { return [names[k], (P & PERM[k]) ? 'Allowed' : 'Not allowed']; });
  }

  /* Encrypt a pdf-lib document with AES-256 (R6). Returns PDF bytes. */
  async function encryptAndSave(doc, userPw, ownerPw, perms) {
    var ctx = doc.context;
    try { if (doc.catalog.get(nm('AcroForm'))) doc.getForm().updateFieldAppearances(); } catch (e) { /* ignore */ }
    await doc.flush();
    var fileKey = randomBytes(32);
    var up = utf8pw(userPw || ''), op = utf8pw(ownerPw ? ownerPw : bytesHex(randomBytes(16)));
    var uvs = randomBytes(8), uks = randomBytes(8);
    var U = concatBytes([await hash6(up, uvs, new Uint8Array(0)), uvs, uks]);
    var UE = cbcEncrypt(await hash6(up, uks, new Uint8Array(0)), new Uint8Array(16), fileKey, false);
    var ovs = randomBytes(8), oks = randomBytes(8);
    var O = concatBytes([await hash6(op, ovs, U), ovs, oks]);
    var OE = cbcEncrypt(await hash6(op, oks, U), new Uint8Array(16), fileKey, false);
    var P = permValue(perms);
    var permsBlock = concatBytes([le32(P), new Uint8Array([255, 255, 255, 255]), strBytes('Tadb'), randomBytes(4)]);
    var Perms = ecbEncrypt(fileKey, permsBlock);
    var encStr = function (s) { return PL.PDFHexString.of(bytesHex(aesEncryptPdf(fileKey, bytesOf(s)))); };
    ctx.enumerateIndirectObjects().forEach(function (pair) {
      var ref = pair[0], obj = pair[1];
      if (obj instanceof PL.PDFStream) {
        var contents = obj instanceof PL.PDFRawStream ? obj.contents : obj.getContents();
        if (!(obj instanceof PL.PDFRawStream) && obj.updateDict) obj.updateDict();
        walkStrings(obj.dict, encStr, ctx, true);
        ctx.assign(ref, PL.PDFRawStream.of(obj.dict, aesEncryptPdf(fileKey, contents)));
      } else if (obj instanceof PL.PDFDict || obj instanceof PL.PDFArray) walkStrings(obj, encStr, ctx, true);
      else if (obj instanceof PL.PDFString || obj instanceof PL.PDFHexString) ctx.assign(ref, encStr(obj));
    });
    var H = function (b) { return PL.PDFHexString.of(bytesHex(b)); };
    var encDict = ctx.obj({
      Filter: 'Standard', V: 5, R: 6, Length: 256, P: P,
      CF: { StdCF: { AuthEvent: 'DocOpen', CFM: 'AESV3', Length: 32 } }, StmF: 'StdCF', StrF: 'StdCF'
    });
    encDict.set(nm('O'), H(O)); encDict.set(nm('U'), H(U)); encDict.set(nm('OE'), H(OE)); encDict.set(nm('UE'), H(UE)); encDict.set(nm('Perms'), H(Perms));
    encDict.set(nm('EncryptMetadata'), PL.PDFBool.True);
    ctx.trailerInfo.Encrypt = ctx.register(encDict);
    var id = bytesHex(randomBytes(16));
    ctx.trailerInfo.ID = ctx.obj([PL.PDFHexString.of(id), PL.PDFHexString.of(id)]);
    return doc.save({ useObjectStreams: false, updateFieldAppearances: false });
  }

  return { md5: md5, sha: sha, rc4: rc4, aesEncryptPdf: aesEncryptPdf, aesDecryptPdf: aesDecryptPdf, openEncrypted: openEncrypted, encryptAndSave: encryptAndSave, isEncryptedBytes: isEncryptedBytes, readEncrypt: readEncrypt, describePerms: describePerms, permValue: permValue };
})();
