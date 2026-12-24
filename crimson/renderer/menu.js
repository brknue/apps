'use strict';
// The menu behind the eye: black screen, a faint orange light in the upper left,
// then Processes / Apps / Research / Homepage appear one by one as plain white text.
// Clicking one pushes the others back and opens its sub menu; the small arrow closes it.
// All text is set with textContent (no innerHTML).

(function () {
  const D = window.CRB_DATA;
  const api = window.crb || null;           // present in the desktop app (preload.js)
  const desktop = !!(api && api.desktop);
  const stage = document.getElementById('stage');
  const mainEl = document.getElementById('main');
  const subEl = document.getElementById('sub');
  const panelEl = document.getElementById('panel');
  const hint = document.getElementById('hint');
  if (window.matchMedia('(pointer: coarse)').matches) hint.textContent = 'tap the iris';
  let timers = [];
  let current = null;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function btn(text, cls, onClick) {
    const b = el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }
  function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }

  function openLink(url) {
    if (api) api.openLink(url).catch((e) => showError(e));
    else window.open(url, '_blank', 'noopener');
  }
  function fmtSize(b) {
    if (b >= 1e9) return (b / 1e9).toFixed(1) + ' GB';
    if (b >= 1e6) return (b / 1e6).toFixed(0) + ' MB';
    return Math.round(b / 1e3) + ' KB';
  }
  function cleanErr(e) { return String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); }

  // ---------- panels (right of the sub menu) ----------
  function panel(title) {
    panelEl.replaceChildren();
    panelEl.scrollTop = 0;
    if (title) panelEl.append(el('h2', null, title));
    return panelEl;
  }
  function showError(e) { panelEl.append(el('p', 'err', cleanErr(e))); }
  function needsDesktop(p) {
    if (desktop) return false;
    p.append(el('p', 'dim', 'This runs in the Windows app. Here in the browser the menus and links work.'));
    const bar = el('div', 'bar');
    bar.append(btn('Get the Windows app', 'act', () => openLink('https://brknue.github.io/apps/crimson/')));
    p.append(bar);
    return true;
  }

  // One panel for every tool in data.js: a button per choice, output below.
  function toolPanel(t) {
    const p = panel(t.label);
    p.append(el('p', 'dim', t.note));
    if (needsDesktop(p)) return;
    const out = el('div', 'out');
    const bar = el('div', 'bar');
    const buttons = [];
    async function run(choice) {
      buttons.forEach((b) => { b.disabled = true; });
      out.textContent = 'Working…';
      try { out.textContent = (await api.tools.run(t.id, choice)).join('\n') || 'Done.'; }
      catch (e) { out.textContent = ''; showError(e); }
      buttons.forEach((b) => { b.disabled = false; });
    }
    for (const [choice, label, ask] of t.choices || [['run', 'Run again']]) {
      const b = btn(label, 'act', () => { if (!ask || window.confirm(ask)) run(choice); });
      buttons.push(b); bar.append(b);
    }
    p.append(bar, out);
    if (t.auto) run('run');
  }

  // a line you can tick
  function tick(label, on, onToggle) {
    const b = btn(label, 'check' + (on ? ' on' : ''), () => { on = !on; onToggle(on); show(on); });
    const show = (v) => { on = v; b.classList.toggle('on', v); b.setAttribute('aria-pressed', String(v)); };
    show(on);
    return { el: b, show };
  }

  // Optimize this PC: pick one or two uses, check, tick the plan, apply. Every setting can be undone.
  const USES = [
    ['gaming', 'Gaming', 'frame rate, low delay, newest game driver'],
    ['work', 'Work', 'office, browser and calls; cool and quiet, no surprise restarts'],
    ['create', 'Creating', 'video, photo, 3D and streaming; Studio driver'],
    ['code', 'Coding', 'long paths, file extensions, no surprise restarts'],
    ['monitor', 'Monitor', 'highest safe Hz, full resolution, G-SYNC or FreeSync, sharp text; also works alone'],
  ];
  function optimizerPanel() {
    const p = panel('Optimize this PC');
    p.append(el('p', 'dim', 'What is this PC for? Pick one or two. Crimson looks at the hardware, then sets drivers, graphics and Windows up for exactly that. Monitor is an extra on top.'));
    let uses = [];
    const ticks = {};
    for (const [id, label, note] of USES) {
      ticks[id] = tick(label, false, (on) => {
        uses = uses.filter((x) => x !== id);
        const main = uses.filter((x) => x !== 'monitor');
        if (on && id !== 'monitor' && main.length === 2) { ticks[main[0]].show(false); uses = uses.filter((x) => x !== main[0]); }  // a third pick replaces the oldest
        if (on) uses.push(id);
      });
      ticks[id].el.append(el('span', 'note', note));
      if (id === 'monitor') p.append(el('p', 'head', 'Extra'));
      p.append(ticks[id].el);
    }
    if (needsDesktop(p)) return;
    const body = el('div'), out = el('div', 'out');
    out.setAttribute('role', 'status');
    const check = btn('Check this PC', 'act', scan);
    const undo = btn('Undo my last optimization', 'act', () => work(() => api.boost.undo(), 'Every setting is back to how it was. Drivers and cleaned files stay.'));
    undo.hidden = true;
    const restore = btn('Go back to the restore point', 'act', () => api.boost.restore().catch(showError));
    restore.hidden = true;
    const since = el('p', 'dim');
    const bar = el('div', 'bar'); bar.append(check, undo, restore);
    p.append(bar, since, body, out);
    api.boost.health().then((h) => {
      if (!h) return;
      restore.hidden = !h.restore;
      const day = new Date(h.at).toLocaleDateString();
      const bad = [h.broken.length && 'does not work any more: ' + h.broken.join(', '), h.crashes > h.before && h.crashes + ' crashes (' + h.before + ' in the same time before)'].filter(Boolean);
      since.className = h.worse ? 'warn' : 'dim';
      since.textContent = h.worse ? 'Since the optimization on ' + day + ': ' + bad.join('; ') + '. Undo the settings first; if that does not help, go back to the restore point.' : 'Since the optimization on ' + day + ': no new crashes, every part works.';
    }).catch(() => {});
    api.boost.state().then((s) => { undo.hidden = !s.undo; }).catch(showError);

    async function scan() {
      if (!uses.length) { out.textContent = 'Pick at least one.'; return; }
      check.disabled = undo.disabled = true; body.replaceChildren();
      out.textContent = 'Looking at the hardware, the settings and the newest drivers… (up to a minute)';
      try { plan(await api.boost.scan(uses)); out.textContent = ''; } catch (e) { out.textContent = 'The check stopped, nothing was changed. Reason: ' + cleanErr(e); }
      check.disabled = undo.disabled = false;
    }

    function plan(r) {
      const s = r.specs, x = s.screens[0];
      undo.hidden = !r.undo;
      body.append(el('p', null, [s.cpu, ...s.gpus.map((g) => g.name + (g.vram ? ' ' + g.vram + ' GB' : '')), s.ram + ' GB memory', s.diskType,
        x && x.w + ' × ' + x.h + ' at ' + x.hz + ' Hz', s.os, s.laptop ? 'laptop' : 'desktop'].filter(Boolean).join('  ·  ')));
      const picked = new Set();
      let group = null;
      for (const i of r.items.filter((y) => !y.done)) {
        if (i.group !== group) { group = i.group; body.append(el('p', 'head', group)); }
        if (i.on) picked.add(i.id);
        const t = tick(i.label + (i.admin ? '  (admin)' : ''), i.on, (on) => { if (on) picked.add(i.id); else picked.delete(i.id); });
        if (i.why) t.el.append(el('span', 'note', i.why));
        body.append(t.el);
      }
      const done = r.items.filter((y) => y.done).map((y) => y.label);
      if (done.length) body.append(el('p', 'head', 'Already right'), el('p', 'dim', done.join('  ·  ')));
      if (r.tips.length) body.append(el('p', 'head', 'Only you can do this'), ...r.tips.map((t) => el('p', null, t)));
      if (!r.items.some((y) => !y.done)) { body.append(el('p', null, 'Nothing to improve here.')); return; }
      if (r.items.some((y) => !y.done && y.admin)) body.append(el('p', 'dim', 'Anything marked (admin) gets a Windows restore point first.'));
      const go = btn('Optimize', 'act', () => {
        if (!picked.size) { out.textContent = 'Tick at least one.'; return; }
        body.replaceChildren();
        work(() => api.boost.apply([...picked]), 'Done. Restart the PC to finish.');
      });
      const b2 = el('div', 'bar'); b2.append(go); body.append(b2);
    }

    async function work(fn, end) {
      check.disabled = undo.disabled = true; body.replaceChildren();
      const lines = []; let load = '';
      const draw = () => { out.textContent = lines.concat(load || []).join('\n'); };
      const off = api.boost.onProgress((l) => {
        if (typeof l === 'string') { lines.push(l); load = ''; }
        else load = 'Downloading the graphics driver… ' + fmtSize(l.received) + (l.total ? ' of ' + fmtSize(l.total) + ' (' + Math.floor((l.received / l.total) * 100) + ' %)' : '');
        draw();
      });
      out.textContent = 'Working…';
      try {
        const r = await fn();
        undo.hidden = !r.undo;
        const bad = lines.filter((l) => /^(FAIL|SKIP)/.test(l)).length;
        lines.push('', bad ? 'Finished, but ' + bad + ' of these did not work (see above). The rest is done.' : end);
      } catch (e) { lines.push(cleanErr(e)); }
      off(); load = ''; draw();
      check.disabled = undo.disabled = false;
    }
  }

  function usbPanel() {
    const p = panel('Optimizer on a USB stick');
    p.append(el('p', 'dim', 'Copies the optimizer onto a stick, so you can clean any Windows PC: open the stick there and double-click Start-Optimizer.bat.'));
    if (needsDesktop(p)) return;
    const list = el('div');
    const out = el('div');
    const bar = el('div', 'bar');
    bar.append(btn('Refresh', 'act', load));
    p.append(list, bar, out);

    async function load() {
      list.replaceChildren(el('p', 'dim', 'Looking for USB sticks…')); out.replaceChildren();
      let drives;
      try { drives = await api.usb.list(); } catch (e) { list.replaceChildren(); showError(e); return; }
      list.replaceChildren();
      if (!drives.length) { list.append(el('p', null, 'No USB stick found. Plug one in, then Refresh.')); return; }
      list.append(el('p', 'dim', 'Pick the stick:'));
      for (const d of drives) {
        const row = el('div', 'row');
        const name = d.drive + '  ' + (d.label || 'USB stick');
        row.append(btn(name, 'act grow', () => confirmCopy(d)), el('span', 'num', fmtSize(d.free) + ' free of ' + fmtSize(d.size)));
        list.append(row);
      }
    }
    function confirmCopy(d) {
      out.replaceChildren();
      const q = el('p', null, 'Copy the folder CRB-Optimizer to ' + d.drive + '? Nothing else on the stick is changed.');
      const bar2 = el('div', 'bar');
      bar2.append(
        btn('Copy', 'act', async () => {
          out.replaceChildren(el('p', 'dim', 'Copying…'));
          try {
            const r = await api.usb.copy(d.drive);
            out.replaceChildren(el('p', 'ok', 'Done: ' + r.folder), el('p', 'dim', 'On any PC: open the stick, open CRB-Optimizer, double-click Start-Optimizer.bat.'));
          } catch (e) { out.replaceChildren(); showError(e); }
        }),
        btn('Cancel', 'act', () => out.replaceChildren()));
      out.append(q, bar2);
    }
    load();
  }

  function processPanel() {
    const p = panel('Running processes');
    p.append(el('p', 'dim', 'The 40 programs using the most memory. Ending one closes it without saving.'));
    if (needsDesktop(p)) return;
    const list = el('div');
    const bar = el('div', 'bar'); bar.append(btn('Refresh', 'act', load));
    p.append(bar, list);
    async function load() {
      list.replaceChildren(el('p', 'dim', 'Loading…'));
      let rows;
      try { rows = await api.processes.list(); } catch (e) { list.replaceChildren(); showError(e); return; }
      list.replaceChildren();
      for (const r of rows) {
        const row = el('div', 'row');
        const name = el('span', 'grow', r.name + (r.title ? '  ·  ' + r.title : ''));
        row.append(name, el('span', 'num', r.mb + ' MB'));
        if (r.protected) row.append(el('span', 'num', 'Windows'));
        else {
          const end = btn('end', 'act', () => {
            const keep = btn('keep', 'act', () => { yes.replaceWith(end); keep.remove(); });
            const yes = btn('end ' + r.name + '?', 'act', async () => {
              try { await api.processes.end(r.pid); row.remove(); } catch (e) { showError(e); }
            });
            end.replaceWith(yes); yes.after(keep);
          });
          row.append(end);
        }
        list.append(row);
      }
    }
    load();
  }

  async function reportPanel() {
    const p = panel('PC report');
    if (needsDesktop(p)) return;
    const out = el('div', 'out', 'Reading…');
    p.append(out);
    try { out.textContent = (await api.report()).join('\n'); } catch (e) { out.textContent = ''; showError(e); }
  }

  function resetPanel() {
    const p = panel('Reset Windows');
    p.append(
      el('p', null, 'To wipe the whole PC clean, use the reset built into Windows: Recovery → Reset this PC → Remove everything.'),
      el('p', 'dim', 'Windows shows what will be erased and asks before it starts. Back up your files first; afterwards Windows is like new and your files and apps are gone.'),
      el('p', 'dim', 'Crimson never erases anything by itself; this only opens the Windows page.'));
    if (needsDesktop(p)) return;
    const bar = el('div', 'bar');
    bar.append(btn('Open Recovery settings', 'act', () => api.windowsReset().catch(showError)));
    p.append(bar);
  }

  async function updatePanel() {
    const p = panel('Check for updates');
    if (!desktop) {
      p.append(el('p', 'dim', 'This browser version is always the newest. The Windows app checks for itself here.'));
      const bar = el('div', 'bar');
      bar.append(btn('Get the Windows app', 'act', () => openLink('https://brknue.github.io/apps/crimson/')));
      p.append(bar);
      return;
    }
    const out = el('p', 'dim', 'Asking GitHub…');
    p.append(out);
    let r;
    try { r = await api.update.check(); } catch (e) { out.remove(); showError(e); return; }
    out.textContent = 'You have ' + r.current + '. Newest: ' + r.latest + '.';
    const bar = el('div', 'bar');
    if (!r.newer) {
      p.append(el('p', 'ok', 'Crimson is up to date.'));
    } else {
      p.append(el('p', null, 'Crimson ' + r.latest + ' is ready (' + fmtSize(r.size) + '). Updating closes Crimson, installs the new version and starts it again.'));
      const go = btn('Update now', 'act', async () => {
        go.disabled = true; go.textContent = 'Downloading…';
        try { await api.update.install(); go.textContent = 'Restarting…'; }
        catch (e) { go.disabled = false; go.textContent = 'Update now'; showError(e); }
      });
      bar.append(go);
    }
    bar.append(btn('What is new', 'act', () => openLink(r.page)));
    p.append(bar);
  }

  // Download OLLM: check GitHub, download the installer with progress (checksum-verified), install, or start it
  async function ollmPanel() {
    const p = panel('OLLM');
    p.append(el('p', null, 'An AI workspace that runs on your own computer: chat, research, code and agents with open models. Free and open source.'));
    if (!desktop) {
      const bar = el('div', 'bar');
      bar.append(btn('Open the OLLM website', 'act', () => openLink('https://brknue.github.io/OLLM/')));
      p.append(el('p', 'dim', 'The Windows app of Crimson can download and start OLLM for you.'), bar);
      return;
    }
    const out = el('p', 'dim', 'Asking GitHub for the newest OLLM…');
    p.append(out);
    let s;
    try { s = await api.ollm.status(); } catch (e) { out.remove(); showError(e); return; }
    const bar = el('div', 'bar');
    if (s.installed) {
      out.textContent = 'OLLM is installed on this PC.' + (s.latest ? ' Newest version: ' + s.latest.version + '.' : '');
      bar.append(btn('Start OLLM', 'act', () => api.ollm.launch().then((r) => { if (!r.started) showError(new Error('OLLM was not found')); }).catch(showError)));
    } else if (s.latest) out.textContent = 'OLLM ' + s.latest.version + ' for Windows, ' + fmtSize(s.latest.size) + '. Not installed yet.';
    else out.textContent = s.error || 'No OLLM release found.';
    if (s.latest) {
      const prog = el('p', 'dim');
      const go = btn(s.installed ? 'Download the newest installer' : 'Download OLLM', 'act', async () => {
        go.disabled = true;
        const off = api.ollm.onProgress((x) => { prog.textContent = 'Downloading… ' + fmtSize(x.received) + ' of ' + fmtSize(x.total) + (x.total ? ' (' + Math.floor((x.received / x.total) * 100) + ' %)' : ''); });
        try {
          const r = await api.ollm.download();
          const parts = String(r.file).split(/[\\/]/);
          prog.textContent = 'Downloaded and checked (SHA-256 matches): ' + parts.pop() + ' in your ' + (parts.pop() || 'Downloads') + ' folder.';
          go.remove();
          const inst = btn('Install OLLM', 'act', async () => {
            try { await api.ollm.install(); p.append(el('p', 'ok', 'The OLLM setup is open. Follow it; when it finishes, OLLM starts and suggests models for this PC.')); } catch (e) { showError(e); }
          });
          bar.prepend(inst);
        } catch (e) { go.disabled = false; prog.textContent = ''; showError(e); } finally { off(); }
      });
      bar.append(go);
      p.append(prog);
    }
    bar.append(btn('Website', 'act', () => openLink('https://brknue.github.io/OLLM/')));
    if (s.latest) bar.append(btn('What is new', 'act', () => openLink(s.latest.page)));
    p.append(bar,
      el('p', 'dim', 'How it installs: the setup asks where to put OLLM (no admin rights needed) and adds a desktop shortcut. Windows may warn because the installer is not signed yet: More info → Run anyway. On first start OLLM looks at your PC and recommends a model; nothing big downloads until you click Install.'));
  }

  // "upload crimson": the newest Crimson from GitHub onto a USB stick (or a folder the user picks)
  async function uploadPanel() {
    closeSub();
    const p = panel('Upload Crimson');
    if (!desktop) {
      p.append(el('p', 'dim', 'This puts the newest Crimson onto a USB stick. It works in the Windows app; here you can download it.'));
      const bar = el('div', 'bar'); bar.append(btn('Download Crimson', 'act', () => openLink('https://brknue.github.io/apps/crimson/'))); p.append(bar);
      return;
    }
    const out = el('p', 'dim', 'Pick the USB stick (or any folder) in the window that opens…');
    p.append(out);
    let r;
    try {
      const pending = api.uploadCrimson();
      setTimeout(() => { if (out.isConnected && !r) out.textContent = 'Downloading the newest Crimson from GitHub and copying it… (about 150 MB)'; }, 4000);
      r = await pending;
    } catch (e) { out.remove(); showError(e); return; }
    if (!r) { out.textContent = 'Nothing copied.'; return; }
    out.remove();
    p.append(el('p', 'ok', 'Crimson ' + r.version + ' is now in ' + r.folder), el('p', 'dim', 'On any Windows PC: open that folder and start Crimson.exe. Nothing needs to be installed.'));
  }

  // ---------- sub menus ----------
  // Entries with a group get a small heading whenever the group changes.
  const BUILT_IN = [
    { group: 'Clean', label: 'Optimize this PC', note: 'for gaming, work, creating, coding and your monitor', open: optimizerPanel },
    { group: 'Clean', label: 'Optimizer on USB stick', note: 'pick a stick, put it on there', open: usbPanel },
    { group: 'Check', label: 'PC report', note: 'Windows, disks, startup apps', open: reportPanel },
    { group: 'Check', label: 'Running processes', note: 'see and end what uses memory', open: processPanel },
    { group: 'Fix', label: 'Reset Windows', note: 'wipe the PC with Windows’ own reset', open: resetPanel },
  ];
  const GROUPS = ['Clean', 'Check', 'Tweak', 'Fix'];
  const SUBS = {
    Processes: () => {
      const all = BUILT_IN.concat(D.tools.map((t) => ({ group: t.group, label: t.label, note: t.note, open: () => toolPanel(t) })));
      return GROUPS.flatMap((g) => all.filter((x) => x.group === g));
    },
    Apps: () => D.apps.map((a) => a.panel === 'ollm' ? { group: a.group, label: a.name, note: a.note, open: ollmPanel } : ({
      group: a.group, label: a.name, note: a.note,
      run: async () => {
        if (a.launch && desktop) {
          try {
            const r = await api.launchApp(a.launch);
            if (r.started) return;
          } catch (e) { /* not installed: fall back to the page, which has the downloads */ }
        }
        openLink(a.url);
      },
    })),
    Research: () => [
      ...D.research.papers.map((x) => ({ group: 'Papers', label: x.t, note: x.s, links: [['paper', x.p], ['easy explained', x.e]] })),
      ...D.research.tools.map((x) => ({ group: 'Tools', label: x.name, note: x.note, run: () => openLink(x.url) })),
      ...D.research.explore.map((x) => ({ group: 'Explore', label: x.name, note: x.note, run: () => openLink(x.url) })),
    ],
    Homepage: () => [
      ...D.homepages.map((h) => ({ group: h.group, label: h.name, note: h.note, run: () => openLink(h.url) })),
      { group: 'This app', label: 'Check for updates', note: 'get the newest Crimson', open: updatePanel },
    ],
  };
  const narrow = window.matchMedia('(max-width: 760px)');

  function openSub(name, itemEl) {
    if (current === name) return closeSub();
    current = name;
    findEl.value = '';
    for (const it of mainEl.children) {
      it.classList.toggle('active', it === itemEl);
      it.classList.toggle('pushed', it !== itemEl);
    }
    renderSub(SUBS[name](), false);
  }

  // instant: no fade-in cascade (search re-renders on every key)
  function renderSub(entries, instant) {
    subEl.replaceChildren(); panel(null);
    if (!entries.length) subEl.append(el('p', 'note', 'Nothing found'));
    let group = null;
    entries.forEach((s, i) => {
      // the cascade stops after ~12 entries so long lists don't take seconds to appear
      const delay = instant ? '0ms' : (120 + Math.min(i, 12) * 45) + 'ms';
      if (s.group && s.group !== group) {
        group = s.group;
        const h = el('div', 'sub-head sub-item', group);
        h.style.animationDelay = delay;
        subEl.append(h);
      }
      const w = el('div', 'sub-item');
      w.style.animationDelay = delay;
      const b = btn(s.label, null, () => {
        for (const o of subEl.querySelectorAll('button.on')) o.classList.remove('on');
        if (s.open) {
          b.classList.add('on'); s.open();
          // phones: the panel sits below the list, bring it into view
          if (narrow.matches) panelEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        else if (s.run) s.run();
        else if (s.links) openLink(s.links[0][1]);
      });
      w.append(b);
      if (s.note) w.append(el('span', 'note', s.note));
      if (s.links) {
        const l = el('span', 'links');
        for (const [t, u] of s.links) l.append(btn(t, null, () => openLink(u)));
        w.append(l);
      }
      subEl.append(w);
    });
    subEl.scrollTop = 0;
  }

  function closeSub() {
    current = null;
    if (findEl) findEl.value = '';
    for (const it of mainEl.children) it.classList.remove('active', 'pushed');
    subEl.replaceChildren(); panel(null);
  }

  // Search: one box under the menus, matches every entry of all four by name and note.
  const MENUS = ['Processes', 'Apps', 'Research', 'Homepage'];
  let findEl = null;
  // "wifi" finds "Wi-Fi", "grun" finds "Grüner": ignore case, accents, spaces and dashes
  const norm = (t) => String(t).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  function search() {
    const q = norm(findEl.value);
    if (!q) { if (current === 'search') closeSub(); return; }
    current = 'search';
    for (const it of mainEl.children) it.classList.remove('active', 'pushed');
    renderSub(MENUS.flatMap((n) => SUBS[n]()
      .filter((x) => norm(x.label + ' ' + (x.note || '')).includes(q))
      .map((x) => Object.assign({}, x, { group: n }))), true);
  }

  function buildMain() {
    mainEl.replaceChildren();
    for (const name of ['Processes', 'Apps', 'Research', 'Homepage']) {
      const item = el('div', 'item');
      const back = btn('◀', 'back', (e) => { e.stopPropagation(); closeSub(); });
      back.setAttribute('aria-label', 'Close ' + name);
      back.tabIndex = -1;
      const label = btn(name, 'label', () => openSub(name, item));
      item.append(back, label);
      mainEl.append(item);
    }
    const up = el('div', 'item find upload');
    up.append(btn('upload crimson', 'upbtn', uploadPanel));
    mainEl.append(up);
    const item = el('div', 'item find');
    findEl = el('input');
    findEl.type = 'search'; findEl.placeholder = 'search'; findEl.setAttribute('aria-label', 'Search all menus');
    findEl.autocomplete = 'off'; findEl.spellcheck = false;
    findEl.addEventListener('input', search);
    item.append(findEl);
    mainEl.append(item);
  }

  // ---------- flow ----------
  function showMenu() {
    window.CrbEye.stop();
    clearTimers();
    buildMain(); closeSub();
    stage.classList.remove('lit', 'leaving');
    stage.hidden = false;
    later(() => stage.classList.add('lit'), 500);
    [...mainEl.children].forEach((it, i) => later(() => it.classList.add('in'), 1300 + i * 260));
    later(() => { const f = mainEl.querySelector('.label'); if (f) f.focus({ preventScroll: true }); }, 2400);
  }

  function backToEye() {
    clearTimers();
    stage.classList.add('leaving');
    later(() => { stage.hidden = true; closeSub(); startEye(); }, 600);
  }

  function startEye() {
    hint.classList.remove('show');
    later(() => hint.classList.add('show'), 5000);
    window.CrbEye.start(showMenu);
  }

  document.addEventListener('eye:zoom', () => { clearTimers(); hint.classList.remove('show'); });
  document.addEventListener('keydown', (e) => {
    if (stage.hidden) return;
    if (e.key === 'Escape') { if (current) closeSub(); else backToEye(); return; }
    if (e.key === '/' && findEl && document.activeElement !== findEl) { e.preventDefault(); findEl.focus(); return; }
    // Arrows: up/down within a column, right into the sub menu, left back to the main menu.
    const f = document.activeElement;
    const col = f && f.closest && f.closest('#main, #sub');
    if (!col) return;
    const list = col.id === 'main' ? [...mainEl.querySelectorAll('.item:not(.pushed) .label')] : [...subEl.querySelectorAll('.sub-item > button')];
    const i = list.indexOf(f);
    let next = null;
    if (e.key === 'ArrowDown') next = list[i + 1] || list[0];
    else if (e.key === 'ArrowUp') next = list[i - 1] || list[list.length - 1];
    else if (e.key === 'ArrowRight' && col.id === 'main') next = subEl.querySelector('.sub-item > button');
    else if (e.key === 'ArrowLeft' && col.id === 'sub') next = mainEl.querySelector('.item.active .label');
    if (next) { e.preventDefault(); next.focus(); }
  });

  startEye();
})();
