'use strict';
// The ASCII eye. A small picture of an eye is painted on a hidden canvas every frame
// (skin, white with veins, red-streaked iris that follows the mouse, pupil, lids),
// then each grid cell is drawn as one coloured character on the visible canvas.

(function () {
  const RAMP = ' .:-=+*xAAHNWM#';
  const view = document.getElementById('eye');
  const vctx = view.getContext('2d');
  const scene = document.createElement('canvas');
  const sctx = scene.getContext('2d', { willReadFrequently: true });
  const small = document.createElement('canvas');
  const mctx = small.getContext('2d', { willReadFrequently: true });

  let W = 0, H = 0, dpr = 1, cols = 0, rows = 0, cw = 0, ch = 0, SS = 2; // SS: scene pixels per cell
  let E = null;                 // eye geometry in screen pixels
  let skin, sclera, shade, iris; // pre-painted layers
  const mouse = { x: 0, y: 0, inside: false, moved: 0 };
  const look = { x: 0, y: 0 };
  let dilate = 0, hover = false;
  let blink = { next: 2500, start: -1 };
  let zoom = null;              // { t0, fx, fy } while zooming into the iris
  let running = false, onDone = null, last = 0, lastDraw = 0, styleCache = new Map(), resizeTimer = 0;
  const FRAME_MS = 33;           // letters redraw at most ~30 times a second: smooth, half the work of 60 Hz

  // --- small deterministic noise -------------------------------------------------
  function hash(x, y) {
    let h = (x * 374761393 + y * 668265263) | 0;
    h = (h ^ (h >>> 13)) * 1274126177 | 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }
  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y) { return vnoise(x, y) * 0.55 + vnoise(x * 2.1, y * 2.1) * 0.3 + vnoise(x * 4.3, y * 4.3) * 0.15; }

  function layer() { const c = document.createElement('canvas'); c.width = scene.width; c.height = scene.height; return c; }

  // Almond-shaped eye opening; k = how open (1 open, 0 shut).
  function almond(ctx, k) {
    const { cx, cy, w, h } = E, l = cx - w / 2, r = cx + w / 2;
    ctx.beginPath();
    ctx.moveTo(l, cy + h * 0.06);
    ctx.bezierCurveTo(cx - w * 0.28, cy - h * 1.02 * k, cx + w * 0.22, cy - h * 1.08 * k, r, cy - h * 0.04);
    ctx.bezierCurveTo(cx + w * 0.2, cy + h * 0.9 * Math.max(k, 0.15), cx - w * 0.26, cy + h * 0.86 * Math.max(k, 0.15), l, cy + h * 0.06);
    ctx.closePath();
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    view.width = Math.round(W * dpr); view.height = Math.round(H * dpr);
    view.style.width = W + 'px'; view.style.height = H + 'px';
    // cell size: ~150 columns, but never more than ~11000 letters per frame (big screens, iPads)
    cw = Math.max(5, Math.min(12, Math.max(W / 150, Math.sqrt(W * H / (1.62 * 11000)))));
    ch = cw * 1.62;
    cols = Math.ceil(W / cw); rows = Math.ceil(H / ch);
    small.width = cols; small.height = rows;
    scene.width = cols * SS; scene.height = rows * SS;
    const ew = Math.min(W * 0.86, H * 1.55);
    E = { cx: W / 2, cy: H * 0.52, w: ew, h: ew * 0.37, R: ew * 0.255 };
    E.pr = E.R * 0.46;
    paintLayers();
    styleCache = new Map();
    vctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    vctx.font = `bold ${Math.round(ch * 0.92)}px Consolas, "Cascadia Mono", "DejaVu Sans Mono", "Courier New", monospace`;
    vctx.textBaseline = 'top';
  }

  function toScene(ctx) { ctx.setTransform(scene.width / W, 0, 0, scene.height / H, 0, 0); }

  function paintLayers() {
    // Skin: dark red, wrinkled, with pale speckles; darker crease above the eye.
    skin = layer();
    const sk = skin.getContext('2d');
    const img = sk.createImageData(skin.width, skin.height);
    const fx = W / skin.width, fy = H / skin.height, s = 1 / (E.w * 0.05);
    for (let j = 0; j < skin.height; j++) {
      for (let i = 0; i < skin.width; i++) {
        const x = i * fx, y = j * fy;
        const dx = (x - E.cx) / (E.w * 0.5), dy = (y - E.cy) / (E.h * 1.25);
        const d = Math.sqrt(dx * dx + dy * dy);
        const n = fbm(x * s, y * s * 1.6);
        const fine = hash(i * 7 + 3, j * 13 + 1);
        const crease = Math.abs(Math.sin(d * 9 + n * 4));
        let v = 0.08 + n * 0.72 - (crease < 0.2 ? 0.3 : 0) - Math.max(0, 1.25 - d) * 0.1;
        if (dy < 0 && d > 1.05 && d < 1.45) v -= 0.22;      // lid crease shadow
        if (d < 1.12) v -= 0.18;                             // dark rim around the eye
        v = Math.max(0, Math.min(1, v));
        let r = 30 + 200 * v, g = 6 + 30 * v * v, b = 10 + 40 * v * v;
        if (n > 0.58 && fine > 0.8 && d > 1.12) { r = 235; g = 225; b = 225; } // pale flecks
        else if (fine > 0.985) { r = 200; g = 40; b = 50; }
        const p = (j * skin.width + i) * 4;
        img.data[p] = r; img.data[p + 1] = g; img.data[p + 2] = b; img.data[p + 3] = 255;
      }
    }
    sk.putImageData(img, 0, 0);

    // Sclera: off-white, greyer and pinker towards the corners, with red veins.
    sclera = layer();
    const sc = sclera.getContext('2d');
    toScene(sc);
    const g = sc.createRadialGradient(E.cx, E.cy, E.R * 0.6, E.cx, E.cy, E.w * 0.52);
    g.addColorStop(0, '#fff8f6'); g.addColorStop(0.65, '#f0dedd'); g.addColorStop(1, '#9a4a50');
    sc.fillStyle = g; sc.fillRect(0, 0, W, H);
    sc.lineCap = 'round';
    for (let k = 0; k < 46; k++) {
      const side = k % 2 ? 1 : -1;
      let x = E.cx + side * E.w * (0.5 - hash(k, 1) * 0.12), y = E.cy + (hash(k, 2) - 0.5) * E.h * 1.6;
      sc.beginPath(); sc.moveTo(x, y);
      const steps = 5 + Math.floor(hash(k, 3) * 6);
      for (let st = 0; st < steps; st++) {
        x -= side * E.w * (0.02 + hash(k, st + 10) * 0.035);
        y += (hash(k, st + 30) - 0.5) * E.h * 0.18;
        sc.lineTo(x, y);
      }
      sc.strokeStyle = `rgba(${170 + hash(k, 4) * 60 | 0},20,30,${0.45 + hash(k, 5) * 0.4})`;
      sc.lineWidth = E.w * (0.002 + hash(k, 6) * 0.005);
      sc.stroke();
    }

    // Shade: shadow of the upper lid and the corners, over sclera and iris.
    shade = layer();
    const sh = shade.getContext('2d');
    toScene(sh);
    const lg = sh.createLinearGradient(0, E.cy - E.h, 0, E.cy + E.h * 0.2);
    lg.addColorStop(0, 'rgba(0,0,0,0.85)'); lg.addColorStop(0.3, 'rgba(20,0,0,0.3)'); lg.addColorStop(1, 'rgba(0,0,0,0)');
    sh.fillStyle = lg; sh.fillRect(0, 0, W, H);
    for (const side of [-1, 1]) {
      const cg = sh.createRadialGradient(E.cx + side * E.w * 0.5, E.cy, 0, E.cx + side * E.w * 0.5, E.cy, E.w * 0.16);
      cg.addColorStop(0, 'rgba(40,0,5,0.7)'); cg.addColorStop(1, 'rgba(40,0,5,0)');
      sh.fillStyle = cg; sh.fillRect(0, 0, W, H);
    }

    // Iris: white with red radial streaks, dark ring at the edge (painted once, 256x256).
    iris = document.createElement('canvas'); iris.width = iris.height = 256;
    const ic = iris.getContext('2d'), c = 128;
    ic.fillStyle = '#ece4e2'; ic.beginPath(); ic.arc(c, c, 126, 0, Math.PI * 2); ic.fill();
    const n = 18;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + (hash(k, 40) - 0.5) * 0.15, wdt = 0.09 + hash(k, 41) * 0.1;
      const rIn = 60 + hash(k, 42) * 8, rOut = 104 + hash(k, 43) * 14;
      ic.beginPath();
      ic.moveTo(c + Math.cos(a - wdt * 0.6) * rIn, c + Math.sin(a - wdt * 0.6) * rIn);
      ic.lineTo(c + Math.cos(a - wdt) * rOut, c + Math.sin(a - wdt) * rOut);
      ic.arc(c, c, rOut, a - wdt, a + wdt);
      ic.lineTo(c + Math.cos(a + wdt * 0.6) * rIn, c + Math.sin(a + wdt * 0.6) * rIn);
      ic.closePath();
      ic.fillStyle = `rgba(${200 + hash(k, 44) * 40 | 0},${30 + hash(k, 45) * 30 | 0},40,0.9)`;
      ic.fill();
    }
    const inner = ic.createRadialGradient(c, c, 50, c, c, 75);
    inner.addColorStop(0, 'rgba(150,20,30,0.9)'); inner.addColorStop(1, 'rgba(150,20,30,0)');
    ic.fillStyle = inner; ic.beginPath(); ic.arc(c, c, 75, 0, Math.PI * 2); ic.fill();
    const ring = ic.createRadialGradient(c, c, 104, c, c, 128);
    ring.addColorStop(0, 'rgba(20,8,8,0)'); ring.addColorStop(0.55, 'rgba(20,8,8,0.9)'); ring.addColorStop(1, 'rgba(10,0,0,1)');
    ic.fillStyle = ring; ic.beginPath(); ic.arc(c, c, 128, 0, Math.PI * 2); ic.fill();
  }

  // --- per frame ---------------------------------------------------------------------
  function irisPos() {
    return { x: E.cx + look.x, y: E.cy + look.y };
  }

  function overIris(x, y) {
    if (!E) return false;
    const p = irisPos();
    if (Math.hypot(x - p.x, y - p.y) > E.R) return false;
    toScene(sctx);
    almond(sctx, 1);
    return sctx.isPointInPath(x * scene.width / W, y * scene.height / H);
  }

  function update(t, dt) {
    // where the eye looks
    let tx = 0, ty = 0;
    if (mouse.inside) {
      const gx = (mouse.x - E.cx) / (W * 0.5), gy = (mouse.y - E.cy) / (H * 0.5);
      const len = Math.hypot(gx, gy), m = len > 1 ? 1 / len : 1;
      tx = gx * m * E.w * 0.17; ty = gy * m * E.h * 0.28;
    } else {
      tx = Math.sin(t / 2300) * E.w * 0.05; ty = Math.sin(t / 3100) * E.h * 0.1;
    }
    const f = Math.min(1, dt * 0.012);
    look.x += (tx - look.x) * f; look.y += (ty - look.y) * f;
    dilate += ((hover ? 1 : 0) - dilate) * Math.min(1, dt * 0.006);
    // blinking
    if (!zoom && blink.start < 0 && t > blink.next) blink.start = t;
  }

  function openness(t) {
    if (blink.start < 0) return 1;
    const p = (t - blink.start) / 170;
    if (p >= 1) { blink.start = -1; blink.next = t + 2500 + Math.random() * 5000; return 1; }
    return 1 - Math.sin(p * Math.PI) * 0.97;
  }

  function paint(t) {
    const ctx = sctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, scene.width, scene.height);
    toScene(ctx);
    let zp = 0;
    if (zoom) {
      zp = Math.min(1, (t - zoom.t0) / 1500);
      const e = zp * zp * zp, s = 1 + 26 * e;
      const ox = zoom.fx + (W / 2 - zoom.fx) * Math.min(1, e * 2), oy = zoom.fy + (H / 2 - zoom.fy) * Math.min(1, e * 2);
      ctx.translate(ox, oy); ctx.scale(s, s); ctx.translate(-zoom.fx, -zoom.fy);
    }
    const k = openness(t);
    ctx.drawImage(skin, 0, 0, W, H);
    ctx.save();
    almond(ctx, k); ctx.clip();
    ctx.drawImage(sclera, 0, 0, W, H);
    const p = irisPos();
    ctx.drawImage(iris, p.x - E.R, p.y - E.R, E.R * 2, E.R * 2);
    const pr = E.pr * (1 + dilate * 0.18 + Math.sin(t / 900) * 0.02);
    const px = p.x + look.x * 0.06, py = p.y + look.y * 0.06;
    ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.ellipse(px - pr * 0.05, py - pr * 0.62, pr * 0.13, pr * 0.09, 0, 0, Math.PI * 2); ctx.fill();
    ctx.drawImage(shade, 0, 0, W, H);
    ctx.restore();
    // lid rims
    almond(ctx, k);
    ctx.strokeStyle = 'rgba(15,0,2,0.95)'; ctx.lineWidth = E.w * 0.016; ctx.stroke();
    return zp;
  }

  function styleFor(r, g, b) {
    const key = (r >> 3) << 10 | (g >> 3) << 5 | (b >> 3);
    let s = styleCache.get(key);
    if (!s) { s = `rgb(${(r >> 3) << 3},${(g >> 3) << 3},${(b >> 3) << 3})`; styleCache.set(key, s); }
    return s;
  }

  function draw(t, fade) {
    mctx.imageSmoothingEnabled = true;
    mctx.clearRect(0, 0, cols, rows);
    mctx.drawImage(scene, 0, 0, cols, rows);
    const d = mctx.getImageData(0, 0, cols, rows).data;
    vctx.fillStyle = '#000'; vctx.fillRect(0, 0, W, H);
    const tick = Math.floor(t / 140);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const p = (y * cols + x) * 4;
        let r = d[p], g = d[p + 1], b = d[p + 2];
        let L = (0.36 * r + 0.5 * g + 0.14 * b) / 255;
        const m = Math.max(r, g, b) / 255;
        L = Math.max(L, m * 0.55);
        if (hash(x * 31 + tick, y * 17) > 0.97) L *= 0.6 + hash(x, y + tick) * 0.7; // shimmer
        L *= fade;
        if (L < 0.1) continue;
        const ci = Math.min(RAMP.length - 1, Math.floor(L * (RAMP.length - 0.01)));
        const ch_ = RAMP[ci];
        if (ch_ === ' ') continue;
        const boost = (0.4 + 0.6 * m) / Math.max(0.05, m) * fade;
        vctx.fillStyle = styleFor(Math.min(255, r * boost) | 0, Math.min(255, g * boost) | 0, Math.min(255, b * boost) | 0);
        vctx.fillText(ch_, x * cw, y * ch);
      }
    }
  }

  function frame(t) {
    if (!running) return;
    if (lastDraw && t - lastDraw < FRAME_MS - 2) { requestAnimationFrame(frame); return; }
    lastDraw = t;
    const dt = last ? Math.min(64, t - last) : 16; last = t;
    update(t, dt);
    const zp = paint(t);
    draw(t, zoom ? Math.max(0, 1 - Math.max(0, zp - 0.55) / 0.45) : 1);
    if (zoom && zp >= 1) {
      running = false;
      vctx.fillStyle = '#000'; vctx.fillRect(0, 0, W, H);
      const cb = onDone; onDone = null; zoom = null;
      if (cb) cb();
      return;
    }
    requestAnimationFrame(frame);
  }

  function setPointer(x, y) {
    mouse.x = x; mouse.y = y; mouse.inside = true;
    hover = !zoom && overIris(x, y);
    view.style.cursor = hover ? 'pointer' : 'default';
  }

  view.addEventListener('pointermove', (e) => setPointer(e.clientX, e.clientY));
  view.addEventListener('pointerdown', (e) => setPointer(e.clientX, e.clientY));
  document.addEventListener('pointerleave', () => { mouse.inside = false; hover = false; });
  window.addEventListener('blur', () => { mouse.inside = false; });
  view.addEventListener('click', (e) => {
    if (zoom || !running) return;
    if (!overIris(e.clientX, e.clientY)) return;
    const p = irisPos();
    zoom = { t0: performance.now(), fx: p.x + look.x * 0.06, fy: p.y + look.y * 0.06 };
    view.style.cursor = 'default';
    document.dispatchEvent(new CustomEvent('eye:zoom'));
  });
  // Re-painting the textures is heavy: wait until the window (or a phone's address bar) stops resizing.
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (running) resize(); }, 150);
  });
  // Keyboard: Enter or Space opens the menu, like clicking the iris.
  view.tabIndex = 0;
  view.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && running && !zoom) { e.preventDefault(); window.CrbEye.clickIris(); }
  });

  window.CrbEye = {
    // Start (or restart) the eye; cb runs once the zoom into the iris is finished.
    start(cb) {
      onDone = cb; zoom = null; last = 0; lastDraw = 0; running = true;
      view.hidden = false;
      resize();
      requestAnimationFrame(frame);
    },
    stop() { running = false; view.hidden = true; },
    // for tests: zoom without a real click
    clickIris() {
      const p = irisPos();
      const ev = new MouseEvent('click', { clientX: p.x, clientY: p.y, bubbles: true });
      view.dispatchEvent(ev);
    },
  };
})();
