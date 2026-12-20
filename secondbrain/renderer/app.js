'use strict';
// The map: the GPU sky (sky.js: black hole, nebula, stars) behind, and on top one 3D cloud of
// stars per category, one star per note, lines for [[links]]. Both use the same camera, so
// dragging turns the whole scene. Plus the Pages panel.
(function () {
  const api = window.brain;
  const cv = document.getElementById('map'), cx = cv.getContext('2d');
  const $ = (id) => document.getElementById(id);
  let W = 0, H = 0, dpr = 1, notes = [], byTitle = new Map(), cats = [], data = null, dust = [];
  const view = { yaw: 0.6, pitch: 0.12, dist: 30, t: [0, 0, 0] }; // camera orbit around a target (the black hole at first)
  let goal = null;                                                // { t, dist } the camera glides to (fly to a star, Home)
  let spin = true, hover = null, selected = null, last = 0, fps = 60, frames = 0, fpsT = 0, cam = null;
  const hasSky = window.Sky && window.Sky.init(document.getElementById('sky'));

  const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967295; };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // one colour per category (pink, violet, sky, mint, amber, coral, lilac, lime, ...)
  const PALETTE = ['255,107,154', '143,123,255', '76,195,255', '94,242,194', '255,198,92', '255,138,76', '199,139,255', '126,224,129', '255,232,140', '120,160,255'];
  const label = (name) => name.replace(/^\d+\s+/, '');   // "02 Projects" -> "Projects" (the number only sorts the folders)
  const ago = (ms) => { const d = Math.floor((Date.now() - ms) / 86400000); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago'; };

  // ---- 3D layout: categories on a ring around the hole, notes in a cloud around their category ----
  function layout() {
    const R = 19;
    cats = [...new Set(notes.map((n) => n.category))].sort().map((name, i, all) => {
      const a = (i / all.length) * Math.PI * 2;
      const rgb = PALETTE[i % PALETTE.length];
      return { name, label: label(name), rgb, x: Math.cos(a) * R, y: (hash(name) - 0.5) * 6, z: Math.sin(a) * R, count: notes.filter((n) => n.category === name).length };
    });
    const cmap = new Map(cats.map((c) => [c.name, c]));
    for (const n of notes) {
      const c = cmap.get(n.category), u = hash(n.title), w = hash(n.title + '#'), k = hash(n.title + '*');
      const spread = 2.5 + Math.min(5, Math.sqrt(c.count) * 0.9), rr = spread * Math.cbrt(k);
      const th = u * Math.PI * 2, ph = Math.acos(2 * w - 1);
      n.x = c.x + rr * Math.sin(ph) * Math.cos(th); n.y = c.y + rr * Math.cos(ph) * 0.55; n.z = c.z + rr * Math.sin(ph) * Math.sin(th);
      n.size = 1.1 + Math.min(2.6, n.links.length * 0.5 + n.body.length / 4000);
      n.rgb = c.rgb; n.phase = u * 6.283;
    }
    dust = Array.from({ length: 900 }, (_, i) => {
      const a = hash('da' + i) * Math.PI * 2, r = 12 + Math.pow(hash('dr' + i), 0.7) * 22;
      return { x: Math.cos(a) * r, y: (hash('dy' + i) - 0.5) * 5, z: Math.sin(a) * r, s: hash('ds' + i) };
    });
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  }

  // camera basis, identical to the shader's: forward looks at the hole, focal 1.6
  function camera() {
    const cp = Math.cos(view.pitch);
    const off = [Math.sin(view.yaw) * cp * view.dist, Math.sin(view.pitch) * view.dist, Math.cos(view.yaw) * cp * view.dist];
    const pos = off.map((v, i) => v + view.t[i]);
    const len = Math.hypot(...off), f = off.map((v) => -v / len);
    let r = [-f[2], 0, f[0]]; const rl = Math.hypot(...r); r = r.map((v) => v / rl);      // cross(f, up)
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]; // cross(r, f)
    return { pos, f, r, u, focal: 1.6 };
  }
  function project(x, y, z) {
    const d = [x - cam.pos[0], y - cam.pos[1], z - cam.pos[2]];
    const zf = d[0] * cam.f[0] + d[1] * cam.f[1] + d[2] * cam.f[2];
    if (zf < 0.5) return null;
    const sx = (d[0] * cam.r[0] + d[1] * cam.r[1] + d[2] * cam.r[2]) / zf * cam.focal;
    const sy = (d[0] * cam.u[0] + d[1] * cam.u[1] + d[2] * cam.u[2]) / zf * cam.focal;
    return { x: W / 2 + sx * H, y: H / 2 - sy * H, k: Math.min(30, view.dist / zf) };
  }

  function frame(t) {
    if (last && t - last < 15) { requestAnimationFrame(frame); return; } // 60 fps is plenty: no extra GPU work on 120/144 Hz screens
    const dt = last ? Math.min(50, t - last) : 16; last = t;
    frames++; if (t - fpsT > 1000) { fps = frames; frames = 0; fpsT = t; $('who').textContent = (data ? data.name : '') + '  ·  ' + fps + ' fps'; }
    if (spin && !drag) view.yaw += dt * 0.00004;
    if (goal) { // glide: a bit closer each frame, done when there
      const k = 1 - Math.pow(0.002, dt / 1000);
      view.t = view.t.map((v, i) => v + (goal.t[i] - v) * k); view.dist += (goal.dist - view.dist) * k;
      if (Math.hypot(...view.t.map((v, i) => v - goal.t[i])) < 0.01 && Math.abs(view.dist - goal.dist) < 0.01) goal = null;
    }
    cam = camera();
    if (hasSky) window.Sky.draw(t, cam);
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.clearRect(0, 0, W, H);
    if (!hasSky) { cx.fillStyle = '#000'; cx.fillRect(0, 0, W, H); }
    // dust around the hole
    cx.fillStyle = 'rgba(255,240,225,.5)';
    for (const d of dust) { const p = project(d.x, d.y, d.z); if (p) { const s = d.s > 0.85 ? 1.6 : 1; cx.fillRect(p.x, p.y, s, s); } }
    // links
    for (const n of notes) n.p = project(n.x, n.y, n.z);
    cx.lineWidth = 0.7;
    for (const n of notes) {
      if (!n.p) continue;
      cx.strokeStyle = 'rgba(' + n.rgb + ',.15)'; cx.beginPath();
      for (const l of n.links) { const m = byTitle.get(l); if (m && m.p) { cx.moveTo(n.p.x, n.p.y); cx.lineTo(m.p.x, m.p.y); } }
      cx.stroke();
    }
    const focus = selected || hover;
    if (focus && focus.p) {
      const key = focus.title.toLowerCase();
      cx.lineWidth = 1.3; cx.strokeStyle = 'rgba(255,255,255,.85)'; cx.beginPath();
      for (const n of notes) {
        if (!n.p) continue;
        if (n === focus) for (const l of n.links) { const m = byTitle.get(l); if (m && m.p) { cx.moveTo(n.p.x, n.p.y); cx.lineTo(m.p.x, m.p.y); } }
        else if (n.links.includes(key)) { cx.moveTo(n.p.x, n.p.y); cx.lineTo(focus.p.x, focus.p.y); }
      }
      cx.stroke();
    }
    // stars, far ones first
    const vis = notes.filter((n) => n.p).sort((a, b) => a.p.k - b.p.k);
    for (const n of vis) {
      const tw = 1 + 0.12 * Math.sin(t * 0.0021 + n.phase);
      const hot = n === focus, r = n.size * Math.min(2.2, n.p.k) * (hot ? 1.5 : tw), g = r * (hot ? 8 : 5.5);
      const grad = cx.createRadialGradient(n.p.x, n.p.y, 0, n.p.x, n.p.y, g);
      grad.addColorStop(0, hot ? 'rgba(255,255,255,.95)' : 'rgba(' + n.rgb + ',.75)'); grad.addColorStop(0.35, 'rgba(' + n.rgb + ',' + (hot ? '.45' : '.22') + ')'); grad.addColorStop(1, 'rgba(' + n.rgb + ',0)');
      cx.fillStyle = grad; cx.beginPath(); cx.arc(n.p.x, n.p.y, g, 0, Math.PI * 2); cx.fill();
      cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(n.p.x, n.p.y, r, 0, Math.PI * 2); cx.fill();
      if (hot) { cx.strokeStyle = 'rgba(255,255,255,.7)'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(n.p.x - g * 0.9, n.p.y); cx.lineTo(n.p.x + g * 0.9, n.p.y); cx.moveTo(n.p.x, n.p.y - g * 0.9); cx.lineTo(n.p.x, n.p.y + g * 0.9); cx.stroke(); }
    }
    // labels
    cx.textAlign = 'center';
    for (const c of cats) {
      const p = project(c.x, c.y, c.z); if (!p) continue;
      cx.font = '600 13px system-ui,Segoe UI,sans-serif'; cx.fillStyle = '#f4f2ff'; cx.fillText(c.label, p.x, p.y - 14);
      cx.fillStyle = 'rgb(' + c.rgb + ')'; cx.beginPath(); cx.arc(p.x, p.y - 30, 3, 0, Math.PI * 2); cx.fill();
      cx.font = '11px system-ui,Segoe UI,sans-serif'; cx.fillStyle = '#8a8a8a'; cx.fillText(c.count + (c.count === 1 ? ' idea' : ' ideas'), p.x, p.y + 1);
    }
    const home = project(0, -2.2, 0);
    if (home) pill('Home', home.x, home.y + 18);
    requestAnimationFrame(frame);
  }
  function pill(text, x, y) {
    cx.font = '12px system-ui,Segoe UI,sans-serif'; const w = cx.measureText(text).width + 22;
    cx.fillStyle = 'rgba(25,25,25,.85)'; cx.strokeStyle = '#3a3a3a'; cx.beginPath(); cx.roundRect(x - w / 2, y - 12, w, 24, 12); cx.fill(); cx.stroke();
    cx.fillStyle = '#ddd'; cx.fillText(text, x, y + 4);
  }

  // ---- pointer: drag turns the scene, wheel zooms, hover shows the title, click opens the page ----
  function nearest(x, y) {
    let best = null, bd = 16 * 16;
    for (const n of notes) { if (!n.p) continue; const d = (n.p.x - x) ** 2 + (n.p.y - y) ** 2; if (d < bd) { bd = d; best = n; } }
    return best;
  }
  let drag = null;
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch, t: view.t.slice(), pan: e.button === 2 || e.shiftKey, moved: false };
    goal = null; cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', (e) => {
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) { drag.moved = true; cv.classList.add('drag'); }
      if (drag.pan) { // slide the target in the screen plane, faster when zoomed out
        const k = view.dist / (H * cam.focal);
        view.t = drag.t.map((v, i) => v - cam.r[i] * dx * k + cam.u[i] * dy * k);
      } else { view.yaw = drag.yaw - dx * 0.005; view.pitch = Math.max(-1.25, Math.min(1.25, drag.pitch + dy * 0.004)); }
      return;
    }
    hover = nearest(e.clientX, e.clientY);
    const tip = $('tip');
    if (hover) { tip.hidden = false; tip.textContent = hover.title; tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; } else tip.hidden = true;
    cv.style.cursor = hover ? 'pointer' : '';
  });
  cv.addEventListener('pointerup', (e) => {
    const moved = drag && drag.moved; drag = null; cv.classList.remove('drag');
    if (!moved) { const n = nearest(e.clientX, e.clientY); if (n) openNote(n); }
  });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1 / 1.1 : 1.1); }, { passive: false });
  const zoomBy = (f) => { goal = null; view.dist = Math.max(2.5, Math.min(90, view.dist * f)); };
  const flyTo = (n) => { goal = { t: [n.x, n.y, n.z], dist: 7 }; };
  const resetView = () => { goal = { t: [0, 0, 0], dist: 30 }; view.pitch = 0.12; selected = null; };
  $('zin').onclick = () => zoomBy(0.8); $('zout').onclick = () => zoomBy(1.25); $('reset').onclick = resetView; $('home').onclick = resetView;
  $('pause').onclick = function () { spin = !spin; this.textContent = spin ? '❚❚' : '▶'; this.setAttribute('aria-label', spin ? 'Pause rotation' : 'Resume rotation'); };
  $('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());

  // ---- Pages panel ----
  const panel = $('panel');
  function showPanel(on) { panel.hidden = !on; $('pagesBtn').setAttribute('aria-expanded', String(on)); if (on) $('greet').classList.add('gone'); }
  $('pagesBtn').onclick = () => showPanel(panel.hidden);
  $('close').onclick = () => showPanel(false);
  $('folderBtn').onclick = () => api.openFolder();
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); showPanel(true); $('q').focus(); }
    if (e.key === 'Escape') { if (!panel.hidden) showPanel(false); else resetView(); }
  });
  function fillPick(list) {
    const sel = $('pick'); sel.innerHTML = '';
    const groups = {};
    for (const n of list) (groups[n.category] = groups[n.category] || []).push(n);
    for (const c of Object.keys(groups).sort()) {
      const og = document.createElement('optgroup'); og.label = label(c);
      for (const n of groups[c].sort((a, b) => a.title.localeCompare(b.title))) { const o = document.createElement('option'); o.value = n.title; o.textContent = n.title; og.appendChild(o); }
      sel.appendChild(og);
    }
    if (selected) sel.value = selected.title;
  }
  $('q').addEventListener('input', function () {
    const w = this.value.toLowerCase().split(/\s+/).filter(Boolean);
    const list = notes.filter((n) => w.every((x) => (n.title + ' ' + n.body).toLowerCase().includes(x)));
    fillPick(list); if (list[0] && w.length) openNote(list[0], true);
  });
  $('pick').addEventListener('change', function () { const n = byTitle.get(this.value.toLowerCase()); if (n) openNote(n, true); });

  // Markdown as Obsidian writes it: properties block (shown as tags), headings, lists, tasks, quotes and
  // callouts, tables, code blocks, rules, bold, italics, highlights, code, web links, [[page links]] and ![[embeds]]
  function md(src) {
    const inline = (x) => esc(x)
      .replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|\W)\*([^*]+)\*/g, '$1<i>$2</i>')
      .replace(/==([^=]+)==/g, '<mark>$1</mark>')
      .replace(/!?\[\[([^\]|#\\]+)(?:#[^\]|\\]*)?\\?(?:\|([^\]]+))?\]\]/g, (m, t, lab) => `<button type="button" class="lnk" data-page="${t.trim()}">${lab || t}</button>`)
      .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/(^|\s)#([A-Za-z][\w/-]*)/g, '$1<span class="chip">#$2</span>');
    let html = '', list = null, quote = false, code = false, table = false;
    const close = () => { if (list) { html += '</' + list + '>'; list = null; } if (quote) { html += '</blockquote>'; quote = false; } if (table) { html += '</table>'; table = false; } };
    for (const line of String(src).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').split(/\r?\n/)) {
      if (/^\s*```/.test(line)) { close(); html += code ? '</code></pre>' : '<pre><code>'; code = !code; continue; }
      if (code) { html += esc(line) + '\n'; continue; }
      const h = /^(#{1,4})\s+(.*)/.exec(line), task = /^\s*[-*]\s+\[( |x|X)\]\s+(.*)/.exec(line), li = /^\s*[-*]\s+(.*)/.exec(line), ol = /^\s*\d+[.)]\s+(.*)/.exec(line), q = /^>\s?(.*)/.exec(line), tr = /^\s*\|(.+)\|\s*$/.exec(line);
      if (q) {
        if (list || table) close();
        const co = /^\[!(\w+)\][-+]?\s*(.*)/.exec(q[1]);
        if (!quote) { html += '<blockquote' + (co ? ' class="callout ' + esc(co[1].toLowerCase()) + '"' : '') + '>'; quote = true; }
        html += co ? '<p class="ctitle">' + inline(co[2] || co[1]) + '</p>' : (q[1].trim() ? '<p>' + inline(q[1]) + '</p>' : '');
        continue;
      }
      if (tr) {
        if (/^[\s|:-]+$/.test(tr[1])) continue;                       // the |---|---| line
        if (!table) { close(); html += '<table>'; table = true; }
        html += '<tr>' + tr[1].split('|').map((c) => '<td>' + inline(c.trim()) + '</td>').join('') + '</tr>'; continue;
      }
      const kind = task || li ? 'ul' : ol ? 'ol' : null;
      if (kind) {
        if (list !== kind) { close(); html += '<' + kind + (task ? ' class="tasks"' : '') + '>'; list = kind; }
        html += task ? '<li class="' + (task[1] === ' ' ? 'todo' : 'done') + '">' + inline(task[2]) + '</li>' : '<li>' + inline((li || ol)[1]) + '</li>';
        continue;
      }
      close();
      if (h) html += `<h${Math.min(4, h[1].length + 1)}>${inline(h[2])}</h${Math.min(4, h[1].length + 1)}>`;
      else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) html += '<hr>';
      else if (line.trim()) html += '<p>' + inline(line) + '</p>';
    }
    close();
    return html + (code ? '</code></pre>' : '');
  }
  const art = () => $('note');
  function openNote(n, keepSearch) {
    selected = n; flyTo(n); showPanel(true); if (!keepSearch) fillPick(notes);
    art().innerHTML = `<span class="tag" style="--c:${(cats.find((c) => c.name === n.category) || {}).rgb || '255,255,255'}">${esc(label(n.category))}</span>${(n.tags || []).map((t) => `<span class="chip">#${esc(t)}</span>`).join('')}<h2>${esc(n.title)}</h2><p class="dim">Updated ${esc(new Date(n.mtime).toLocaleDateString())} · ${ago(n.mtime)}</p>` +
      '<div class="row"><button type="button" class="pbtn" id="editBtn">Edit</button><button type="button" class="pbtn" id="fileBtn">Open file ↗</button></div>' +
      md(n.body.replace(/^(---\r?\n[\s\S]*?\r?\n---\r?\n?)?\s*#\s+.*\n?/, '$1'));
    $('editBtn').onclick = () => edit(n);
    $('fileBtn').onclick = () => api.openFile(n);
  }
  art().addEventListener('click', (e) => {
    const b = e.target.closest('[data-page]'); if (!b) return;
    const n = byTitle.get(b.dataset.page.toLowerCase());
    if (n) openNote(n); else edit({ title: b.dataset.page, category: selected ? selected.category : '01 Inbox', body: '# ' + b.dataset.page + '\n\n' });
  });
  function edit(n) {
    const isNew = !byTitle.has(String(n.title || '').toLowerCase());
    art().innerHTML = `<input class="in" id="eTitle" value="${esc(n.title || '')}" placeholder="Title" aria-label="Title">` +
      `<input class="in" id="eCat" value="${esc(n.category || '01 Inbox')}" list="catList" aria-label="Category" style="margin-top:8px"><datalist id="catList">${cats.map((c) => `<option value="${esc(c.name)}">`).join('')}</datalist>` +
      `<textarea id="eBody" aria-label="Text" style="margin-top:8px">${esc(n.body || '')}</textarea>` +
      '<div class="row" style="margin-top:8px"><button type="button" class="pbtn" id="saveBtn">Save</button><button type="button" class="pbtn" id="cancelBtn">Cancel</button></div><p class="dim" id="eMsg"></p>';
    $('eBody').focus();
    $('cancelBtn').onclick = () => (isNew ? (art().innerHTML = '') : openNote(n));
    $('saveBtn').onclick = async () => {
      try {
        const r = await api.write({ title: $('eTitle').value, category: $('eCat').value, body: $('eBody').value });
        await reload(); const m = byTitle.get(r.title.toLowerCase()); if (m) openNote(m);
      } catch (e) { $('eMsg').textContent = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); }
    };
  }
  $('newBtn').onclick = () => edit({ title: '', category: selected ? selected.category : '01 Inbox', body: '' });
  // Timeline: every note by last change, newest first, grouped by month
  function timeline() {
    let month = '', html = '<h2>Timeline</h2>';
    for (const n of notes.slice().sort((a, b) => b.mtime - a.mtime)) {
      const d = new Date(n.mtime), m = d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
      if (m !== month) { html += (month ? '</ul>' : '') + `<h3>${esc(m)}</h3><ul class="tl">`; month = m; }
      html += `<li><span class="dim">${d.getDate()}.</span> <button type="button" class="lnk" data-page="${esc(n.title)}">${esc(n.title)}</button> <span class="dim">${esc(label(n.category))}</span></li>`;
    }
    art().innerHTML = html + (month ? '</ul>' : '<p class="dim">No notes yet.</p>');
    showPanel(true);
  }
  $('timeBtn').onclick = timeline;
  // Ask my notes: a local model (OLLM) answers from the matching notes; off until port + key are set
  const errText = (e) => String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  async function askPanel() {
    const cfg = await api.ollm();
    art().innerHTML = '<h2>Ask my notes</h2><p class="dim">A model in OLLM on this PC answers from your notes. Nothing goes online.</p>' +
      '<textarea id="aQ" aria-label="Question" placeholder="What did I decide about …?" style="min-height:80px"></textarea>' +
      '<div class="row" style="margin-top:8px"><button type="button" class="pbtn" id="aGo">Ask</button></div><p class="dim" id="aMsg" aria-live="polite"></p><div id="aOut"></div>' +
      `<details${cfg.hasKey ? '' : ' open'} style="margin-top:16px"><summary class="dim">OLLM connection</summary><p class="dim">In OLLM open Settings &gt; Local API, turn it on and copy the port and key.</p>` +
      `<input class="in" id="aPort" inputmode="numeric" placeholder="Port, e.g. 8765" aria-label="OLLM port" value="${esc(cfg.port)}">` +
      `<input class="in" id="aKey" type="password" placeholder="${cfg.hasKey ? 'Key saved (type to replace)' : 'Key'}" aria-label="OLLM key" style="margin-top:8px">` +
      '<div class="row" style="margin-top:8px"><button type="button" class="pbtn" id="aSave">Save</button></div></details>';
    showPanel(true); $('aQ').focus();
    $('aSave').onclick = async () => { const c = await api.ollm({ port: $('aPort').value, key: $('aKey').value || undefined }); $('aMsg').textContent = c.hasKey ? 'Saved.' : 'Enter the key too.'; };
    $('aGo').onclick = async () => {
      const q = $('aQ').value.trim(); if (!q) return;
      $('aMsg').textContent = 'Thinking…'; $('aOut').innerHTML = ''; $('aGo').disabled = true;
      try {
        const r = await api.ask(q);
        $('aMsg').textContent = r.sources.length ? 'From ' + r.sources.length + ' notes:' : 'No matching notes found.';
        $('aOut').innerHTML = md(r.answer) + (r.sources.length ? '<p class="dim">' + r.sources.map((t) => `<button type="button" class="lnk" data-page="${esc(t)}">${esc(t)}</button>`).join(' · ') + '</p>' : '');
      } catch (e) { $('aMsg').textContent = errText(e); } finally { $('aGo').disabled = false; }
    };
  }
  $('askBtn').onclick = askPanel;
  // Random star: fly to a note you may have forgotten (older notes are a bit more likely)
  $('random').onclick = () => {
    if (!notes.length) return;
    const now = Date.now(), w = notes.map((n) => 1 + Math.min(4, (now - n.mtime) / 2592e6)), r = Math.random() * w.reduce((a, b) => a + b, 0);
    let acc = 0; openNote(notes.find((n, i) => (acc += w[i]) >= r) || notes[0]);
  };

  // ---- data ----
  async function reload() {
    data = await api.load();
    notes = data.notes; byTitle = new Map(notes.map((n) => [n.title.toLowerCase(), n]));
    if (selected) selected = byTitle.get(selected.title.toLowerCase()) || null;
    layout(); if (!panel.hidden) fillPick(notes);
  }
  function greet() {
    const day = new Date().toLocaleDateString(undefined, { weekday: 'long' });
    $('hello').textContent = `Happy ${day}, ${data.name}.`;
    const changed = data.lastVisit ? notes.filter((n) => n.mtime > data.lastVisit).sort((a, b) => b.mtime - a.mtime) : [];
    $('since').textContent = data.lastVisit ? 'Since you were last here · ' + ago(data.lastVisit) : 'Your first visit · ' + notes.length + ' notes';
    $('news').textContent = !data.lastVisit ? 'Each star is a note and each line a link. Drag to turn, scroll to zoom, click a star, or press / to search.'
      : changed.length ? changed.length + (changed.length === 1 ? ' note changed: ' : ' notes changed: ') + changed.slice(0, 5).map((n) => n.title).join(', ') + (changed.length > 5 ? ' and more.' : '.')
      : 'Nothing changed since then.';
    setTimeout(() => $('greet').classList.add('gone'), 12000);
  }
  api.onChange(() => reload());
  window.addEventListener('resize', resize);
  window.SB = { count: () => notes.length, sky: () => (hasSky ? window.Sky.scale() : 0) };
  (async () => { await reload(); resize(); greet(); requestAnimationFrame(frame); })();
})();
