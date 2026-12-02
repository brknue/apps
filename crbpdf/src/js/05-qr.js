'use strict';
/* QR Code generator (ISO 18004, byte mode, versions 1–40, error correction L/M/Q/H). Written for CrbPDF. */
CRB.QR = (function () {
  var ECC = {
    L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    Q: [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    H: [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]
  };
  var BLOCKS = {
    L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    Q: [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    H: [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]
  };
  var FMT = { L: 1, M: 0, Q: 3, H: 2 };
  function rawModules(v) { var r = (16 * v + 128) * v + 64; if (v >= 2) { var na = Math.floor(v / 7) + 2; r -= (25 * na - 10) * na - 55; if (v >= 7) r -= 36; } return r; }
  function dataCodewords(v, e) { return Math.floor(rawModules(v) / 8) - ECC[e][v] * BLOCKS[e][v]; }
  function gmul(x, y) { var z = 0; for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 255; }
  function rsDivisor(deg) { var r = new Array(deg).fill(0); r[deg - 1] = 1; var root = 1; for (var i = 0; i < deg; i++) { for (var j = 0; j < r.length; j++) { r[j] = gmul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; } root = gmul(root, 2); } return r; }
  function rsRem(data, div) { var r = div.map(function () { return 0; }); data.forEach(function (b) { var f = b ^ r.shift(); r.push(0); div.forEach(function (c, i) { r[i] ^= gmul(c, f); }); }); return r; }

  function encode(text, ecl, forceMask) {
    ecl = ecl || 'M';
    var bytes = Array.from(new TextEncoder().encode(text)), ver, bits;
    for (ver = 1; ver <= 40; ver++) {
      var cc = ver < 10 ? 8 : 16;
      if (4 + cc + bytes.length * 8 <= dataCodewords(ver, ecl) * 8) break;
    }
    if (ver > 40) throw new Error('Text too long for a QR code.');
    bits = [];
    function put(v, n) { for (var i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); }
    put(4, 4); put(bytes.length, ver < 10 ? 8 : 16); bytes.forEach(function (b) { put(b, 8); });
    var cap = dataCodewords(ver, ecl) * 8;
    put(0, Math.min(4, cap - bits.length));
    put(0, (8 - bits.length % 8) % 8);
    for (var pb = 0xEC; bits.length < cap; pb ^= 0xEC ^ 0x11) put(pb, 8);
    var data = []; for (var i = 0; i < bits.length; i += 8) { var b = 0; for (var k = 0; k < 8; k++) b = (b << 1) | bits[i + k]; data.push(b); }
    // ECC + interleave
    var nb = BLOCKS[ecl][ver], el = ECC[ecl][ver], raw = Math.floor(rawModules(ver) / 8), nShort = nb - raw % nb, shortLen = Math.floor(raw / nb);
    var blocks = [], div = rsDivisor(el), kk = 0;
    for (var bi = 0; bi < nb; bi++) {
      var dat = data.slice(kk, kk + shortLen - el + (bi < nShort ? 0 : 1)); kk += dat.length;
      var ecc = rsRem(dat, div); if (bi < nShort) dat.push(0); blocks.push(dat.concat(ecc));
    }
    var all = [];
    for (var ci = 0; ci < blocks[0].length; ci++) for (var bj = 0; bj < blocks.length; bj++) if (ci !== shortLen - el || bj >= nShort) all.push(blocks[bj][ci]);
    // modules
    var size = ver * 4 + 17, M = [], FN = [];
    for (var y = 0; y < size; y++) { M.push(new Array(size).fill(false)); FN.push(new Array(size).fill(false)); }
    function sf(x, y2, d) { M[y2][x] = d; FN[y2][x] = true; }
    for (var t = 0; t < size; t++) { sf(6, t, t % 2 === 0); sf(t, 6, t % 2 === 0); }
    [[3, 3], [size - 4, 3], [3, size - 4]].forEach(function (c) { for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) { var x = c[0] + dx, yy = c[1] + dy; if (x >= 0 && x < size && yy >= 0 && yy < size) { var dist = Math.max(Math.abs(dx), Math.abs(dy)); sf(x, yy, dist !== 2 && dist !== 4); } } });
    var al = [];
    if (ver > 1) { var na = Math.floor(ver / 7) + 2, step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (na * 2 - 2)) * 2; al = [6]; for (var pos = size - 7; al.length < na; pos -= step) al.splice(1, 0, pos); }
    al.forEach(function (ay, i) { al.forEach(function (ax, j) { if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return; for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) sf(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }); });
    function fmt(mask) {
      var d = (FMT[ecl] << 3) | mask, r = d; for (var i2 = 0; i2 < 10; i2++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      var b2 = ((d << 10) | r) ^ 0x5412, g = function (i3) { return ((b2 >>> i3) & 1) !== 0; };
      for (var i4 = 0; i4 <= 5; i4++) sf(8, i4, g(i4));
      sf(8, 7, g(6)); sf(8, 8, g(7)); sf(7, 8, g(8));
      for (var i5 = 9; i5 < 15; i5++) sf(14 - i5, 8, g(i5));
      for (var i6 = 0; i6 < 8; i6++) sf(size - 1 - i6, 8, g(i6));
      for (var i7 = 8; i7 < 15; i7++) sf(8, size - 15 + i7, g(i7));
      sf(8, size - 8, true);
    }
    fmt(0);
    if (ver >= 7) { var r2 = ver; for (var q = 0; q < 12; q++) r2 = (r2 << 1) ^ ((r2 >>> 11) * 0x1F25); var vb = (ver << 12) | r2; for (var q2 = 0; q2 < 18; q2++) { var bit = ((vb >>> q2) & 1) !== 0, a = size - 11 + q2 % 3, bb = Math.floor(q2 / 3); sf(a, bb, bit); sf(bb, a, bit); } }
    var idx = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) for (var j2 = 0; j2 < 2; j2++) {
        var x2 = right - j2, up = ((right + 1) & 2) === 0, y3 = up ? size - 1 - vert : vert;
        if (!FN[y3][x2] && idx < all.length * 8) { M[y3][x2] = ((all[idx >>> 3] >>> (7 - (idx & 7))) & 1) !== 0; idx++; }
      }
    }
    function mask(m) {
      for (var yy = 0; yy < size; yy++) for (var xx = 0; xx < size; xx++) {
        var inv;
        switch (m) { case 0: inv = (xx + yy) % 2 === 0; break; case 1: inv = yy % 2 === 0; break; case 2: inv = xx % 3 === 0; break; case 3: inv = (xx + yy) % 3 === 0; break; case 4: inv = (Math.floor(xx / 3) + Math.floor(yy / 2)) % 2 === 0; break; case 5: inv = xx * yy % 2 + xx * yy % 3 === 0; break; case 6: inv = (xx * yy % 2 + xx * yy % 3) % 2 === 0; break; default: inv = ((xx + yy) % 2 + xx * yy % 3) % 2 === 0; }
        if (inv && !FN[yy][xx]) M[yy][xx] = !M[yy][xx];
      }
    }
    function penalty() {
      var p = 0, dark = 0;
      for (var yy = 0; yy < size; yy++) {
        var runC = null, run = 0, runC2 = null, run2 = 0;
        for (var xx = 0; xx < size; xx++) {
          if (M[yy][xx] === runC) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else { runC = M[yy][xx]; run = 1; }
          if (M[xx][yy] === runC2) { run2++; if (run2 === 5) p += 3; else if (run2 > 5) p++; } else { runC2 = M[xx][yy]; run2 = 1; }
          if (M[yy][xx]) dark++;
          if (xx < size - 1 && yy < size - 1) { var c = M[yy][xx]; if (c === M[yy][xx + 1] && c === M[yy + 1][xx] && c === M[yy + 1][xx + 1]) p += 3; }
          if (xx + 6 < size) { var pat = M[yy][xx] && !M[yy][xx + 1] && M[yy][xx + 2] && M[yy][xx + 3] && M[yy][xx + 4] && !M[yy][xx + 5] && M[yy][xx + 6]; if (pat) p += 40; }
          if (xx + 6 < size) { var pat2 = M[xx][yy] && !M[xx + 1][yy] && M[xx + 2][yy] && M[xx + 3][yy] && M[xx + 4][yy] && !M[xx + 5][yy] && M[xx + 6][yy]; if (pat2) p += 40; }
        }
      }
      var total = size * size, kq = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
      return p + Math.max(0, kq) * 10;
    }
    var best = 0, bestP = Infinity;
    for (var m = 0; m < 8; m++) { mask(m); fmt(m); var pp = penalty(); if (pp < bestP) { bestP = pp; best = m; } mask(m); }
    if (forceMask != null) best = forceMask;
    mask(best); fmt(best);
    return { size: size, modules: M, version: ver };
  }
  /* PNG data of a QR code at `scale` px per module with a 4-module quiet zone. */
  function toCanvas(text, ecl, scale, dark, light) {
    var q = encode(text, ecl), border = 4, s = scale || 8, n = q.size + border * 2;
    var c = newCanvas(n * s, n * s), g = c.getContext('2d');
    g.fillStyle = light || '#ffffff'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = dark || '#000000';
    for (var y = 0; y < q.size; y++) for (var x = 0; x < q.size; x++) if (q.modules[y][x]) g.fillRect((x + border) * s, (y + border) * s, s, s);
    return c;
  }
  /* SVG path (module units, quiet zone included) — used to draw crisp vector QR codes into PDFs. */
  function toPath(text, ecl) {
    var q = encode(text, ecl), d = '', b = 4;
    for (var y = 0; y < q.size; y++) for (var x = 0; x < q.size; x++) if (q.modules[y][x]) d += 'M' + (x + b) + ' ' + (y + b) + 'h1v1h-1z';
    return { d: d, n: q.size + b * 2 };
  }
  return { encode: encode, toCanvas: toCanvas, toPath: toPath };
})();
