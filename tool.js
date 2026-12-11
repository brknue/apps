/* Shared header behaviour for the small CRB web apps: the dark/light switch.
   The theme itself is set before first paint by the inline script in each page. */
(function () {
  'use strict';
  var b = document.getElementById('theme');
  if (!b) return;
  function paint() {
    var d = document.documentElement.getAttribute('data-theme') === 'dark';
    b.textContent = d ? '☀' : '☾';
    b.setAttribute('aria-label', d ? 'Light mode' : 'Dark mode');
    var m = document.querySelector('meta[name=theme-color]');
    if (m) m.setAttribute('content', d ? '#000000' : '#ffffff');
  }
  b.addEventListener('click', function () {
    var n = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', n);
    try { localStorage.setItem('plain.theme', n); } catch (e) {}
    paint();
  });
  paint();
})();
