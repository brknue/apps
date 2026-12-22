/* Shared behaviour for the small CRB web apps: the dark/light switch, and CRB.save().
   The theme itself is set before first paint by the inline script in each page. */
(function () {
  'use strict';
  var b = document.getElementById('theme');
  function paint() {
    var d = document.documentElement.getAttribute('data-theme') === 'dark';
    b.textContent = d ? '☀' : '☾';
    b.setAttribute('aria-label', d ? 'Light mode' : 'Dark mode');
    var m = document.querySelector('meta[name=theme-color]');
    if (m) m.setAttribute('content', d ? '#000000' : '#ffffff');
  }
  if (b) {
    b.addEventListener('click', function () {
      var n = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', n);
      try { localStorage.setItem('plain.theme', n); } catch (e) {}
      paint();
    });
    paint();
  }
  // Save text as a file. Inside the Android app files can't be downloaded,
  // so the text goes to the clipboard instead (paste it into a note or a mail).
  var native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  window.CRB = {
    native: native,
    save: function (name, text, type) {
      if (native) {
        var done = function () { alert(name + ' was copied. Paste it into a note, a mail or a file to keep it.'); };
        var fail = function () { window.CRB.ask('Copy this text to keep it', text, true); };
        if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, fail); else fail();
        return;
      }
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: (type || 'text/plain') + ';charset=utf-8' }));
      a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    },
    // A small text dialog: prompt() does not exist in the Windows app (Electron).
    // Resolves with the text, or null when cancelled. readonly: just show text to copy. long: several lines.
    ask: function (title, value, readonly, long) {
      return new Promise(function (resolve) {
        var d = document.createElement('dialog'), f = document.createElement('form'), h = document.createElement('label'), i = document.createElement(readonly || long ? 'textarea' : 'input'), bar = document.createElement('div'), ok = document.createElement('button'), no = document.createElement('button');
        d.className = 'ask'; f.method = 'dialog'; h.textContent = title; h.htmlFor = 'askInput'; i.id = 'askInput'; i.value = value || ''; i.readOnly = !!readonly;
        bar.className = 'btns'; ok.className = 'btn primary'; ok.textContent = readonly ? 'Done' : 'OK'; ok.value = 'ok'; no.className = 'btn'; no.type = 'button'; no.textContent = 'Cancel';
        bar.append(ok); if (!readonly) bar.append(no); f.append(h, i, bar); d.append(f); document.body.appendChild(d);
        no.addEventListener('click', function () { d.close(''); });
        d.addEventListener('close', function () { var v = d.returnValue === 'ok' && !readonly ? i.value : null; d.remove(); resolve(v); });
        d.showModal(); i.focus(); if (i.select) i.select();
      });
    },
    // Read a file the user picks (works on web, Windows and Android).
    // The Android app also takes pasted text, because save() puts it on the clipboard there.
    open: function (accept, cb, picked) {
      if (native && !picked) {
        window.CRB.ask('Paste the text you copied, or leave this empty to choose a file', '', false, true).then(function (t) { if (t) cb(t, 'Pasted'); else if (t === '') window.CRB.open(accept, cb, true); });
        return;
      }
      var i = document.createElement('input'); i.type = 'file'; i.accept = accept;
      i.onchange = function () { var f = i.files[0]; if (!f) return; var r = new FileReader(); r.onload = function () { cb(String(r.result), f.name); }; r.readAsText(f); };
      i.click();
    }
  };
})();
