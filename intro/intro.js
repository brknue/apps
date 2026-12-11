/* CRB intro, shared by every brknue.github.io site:
   <script src="/apps/intro/intro.js"></script> as the first thing in <head> (not deferred,
   so the page never flashes before the intro).
   The astronaut (Apollo 11, NASA photo AS11-40-5903, public domain) appears, the view zooms
   into the helmet while the visor goes dark, then a short menu appears.
   Shown once per browser tab: moving between the CRB sites does not replay it.
   Click or Esc skips. ?intro forces it, ?nointro turns it off. */
(function () {
  'use strict';
  var KEY = 'crb.intro.seen';
  var q = location.search;
  var seen = false;
  try { seen = sessionStorage.getItem(KEY) === '1'; } catch (e) {}
  if ((seen && !/[?&]intro\b/.test(q)) || /[?&]nointro\b/.test(q) || window.top !== window) return;
  try { sessionStorage.setItem(KEY, '1'); } catch (e) {}

  var BASE = '/apps/intro/';
  var AR = 1700 / 2350;                               // image width / height
  var VISOR = { x: 0.447, y: 0.266, rx: 0.129, ry: 0.0915 }; // visor centre and radii, as parts of the image
  var SITES = [
    ['Projects', '/Claude/'], ['Apps', '/apps/'], ['Websites', '/websites/'], ['Learning', '/learning/'],
    ['Research', '/research/'], ['Games', '/games/'], ['Crimson', '/apps/crimson/renderer/'],
  ];
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Hide the page until the intro is up (this runs in <head>, before the body exists).
  var root = document.documentElement;
  root.classList.add('crb-intro');
  var css = document.createElement('style');
  css.textContent =
    'html.crb-intro{background:#000;overflow:hidden}html.crb-intro body{visibility:hidden}' +
    '#crb-intro{position:fixed;inset:0;z-index:2147483647;background:#000;visibility:visible;overflow:hidden;' +
    'font:300 16px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#fff;transition:opacity .5s}' +
    '#crb-intro.out{opacity:0;pointer-events:none}' +
    '#crb-intro .stage{position:absolute;left:50%;top:50%;transform-origin:0 0;will-change:transform;opacity:0;transition:opacity .9s}' +
    '#crb-intro .stage.on{opacity:1}' +
    '#crb-intro .stage img{display:block;width:100%;height:100%;user-select:none;-webkit-user-drag:none}' +
    '#crb-intro .visor{position:absolute;border-radius:50%;background:radial-gradient(closest-side,#000 0,#000 78%,rgba(0,0,0,0) 100%);opacity:0;will-change:opacity}' +
    '#crb-intro nav{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;' +
    'padding:0 max(28px,12vw);gap:.2em;font-size:clamp(28px,6.5vw,54px);pointer-events:none}' +
    '#crb-intro nav.on{pointer-events:auto}' +
    '#crb-intro nav a{color:#fff;text-decoration:none;opacity:0;transform:translateY(10px);transition:opacity .5s,transform .5s,text-shadow .3s;outline:none}' +
    '#crb-intro nav.on a{opacity:1;transform:none}' +
    '#crb-intro nav a:hover,#crb-intro nav a:focus-visible{text-shadow:0 0 18px rgba(255,150,60,.85)}' +
    '#crb-intro nav a.go{color:#ffb070}' +
    '#crb-intro nav small{display:block;font-size:.34em;color:#777;letter-spacing:.25em;text-transform:uppercase;margin-bottom:.6em;opacity:0;transition:opacity .5s}' +
    '#crb-intro nav.on small{opacity:1}' +
    '#crb-intro .skip{position:absolute;right:max(14px,env(safe-area-inset-right));top:max(12px,env(safe-area-inset-top));background:none;border:0;color:#666;' +
    'font:inherit;font-size:13px;letter-spacing:.2em;text-transform:lowercase;padding:10px;cursor:pointer}' +
    '#crb-intro .skip:hover{color:#bbb}';
  document.head.appendChild(css);

  function current() {
    var p = location.pathname;
    var best = null;
    SITES.forEach(function (s) { if (p.indexOf(s[1]) === 0 && (!best || s[1].length > best[1].length)) best = s; });
    return best;
  }

  function start() {
    var el = document.createElement('div');
    el.id = 'crb-intro';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Welcome to CRB');
    var stage = document.createElement('div'); stage.className = 'stage';
    var img = new Image(); img.alt = 'An Apollo 11 astronaut on the Moon'; img.decoding = 'async';
    var visor = document.createElement('div'); visor.className = 'visor';
    stage.append(img, visor);
    var nav = document.createElement('nav'); nav.setAttribute('aria-label', 'CRB sites');
    var skip = document.createElement('button'); skip.className = 'skip'; skip.type = 'button'; skip.textContent = 'skip';
    el.append(stage, nav, skip);
    document.body.appendChild(el);

    // menu: Continue (this page) first, then the other sites
    var here = current();
    var small = document.createElement('small'); small.textContent = 'CRB';
    nav.appendChild(small);
    var go = document.createElement('a'); go.href = location.href; go.className = 'go';
    go.textContent = here ? 'Continue to ' + here[0] : 'Continue';
    go.addEventListener('click', function (e) { e.preventDefault(); close(); });
    nav.appendChild(go);
    SITES.forEach(function (s) {
      if (s === here) return;
      var a = document.createElement('a'); a.href = s[1]; a.textContent = s[0]; nav.appendChild(a);
    });
    var links = nav.querySelectorAll('a');

    // fit the image inside the screen (any shape), centred
    var box = { w: 0, h: 0 };
    function fit() {
      var vw = innerWidth, vh = innerHeight;
      box.h = Math.min(vh * 0.96, vw / AR * 0.96); box.w = box.h * AR;
      stage.style.width = box.w + 'px'; stage.style.height = box.h + 'px';
      visor.style.left = (VISOR.x - VISOR.rx) * 100 + '%'; visor.style.top = (VISOR.y - VISOR.ry) * 100 + '%';
      visor.style.width = VISOR.rx * 2 * 100 + '%'; visor.style.height = VISOR.ry * 2 * 100 + '%';
      if (!zoomed) stage.style.transform = 'translate(' + (-box.w / 2) + 'px,' + (-box.h / 2) + 'px)';
    }
    // zoom: scale around the visor centre and move it to the middle of the screen,
    // far enough that the (now dark) visor covers the whole screen
    function zoomTransform() {
      var vx = VISOR.x * box.w, vy = VISOR.y * box.h;
      var s = Math.hypot(innerWidth, innerHeight) / (Math.min(VISOR.rx * box.w, VISOR.ry * box.h) * 2) * 1.25;
      return 'translate(' + (-vx * s) + 'px,' + (-vy * s) + 'px) scale(' + s + ')';
    }

    var zoomed = false, done = false, timers = [];
    function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
    function showMenu() {
      if (done) return; done = true;
      timers.forEach(clearTimeout);
      stage.style.transition = 'opacity .4s'; stage.style.opacity = '0';
      skip.hidden = true;
      nav.classList.add('on');
      for (var i = 0; i < links.length; i++) links[i].style.transitionDelay = (reduce ? 0 : 80 + i * 70) + 'ms';
      setTimeout(function () { links[0].focus({ preventScroll: true }); }, reduce ? 0 : 300);
    }
    function close() {
      timers.forEach(clearTimeout);
      el.classList.add('out');
      root.classList.remove('crb-intro');
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', fit);
      setTimeout(function () { el.remove(); css.remove(); }, 550);
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (!done && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); showMenu(); }
    }
    document.addEventListener('keydown', onKey);
    skip.addEventListener('click', function (e) { e.stopPropagation(); showMenu(); });
    el.addEventListener('click', function (e) { if (!done && e.target !== skip) showMenu(); });
    window.addEventListener('resize', fit);
    fit();

    if (reduce) { showMenu(); return; }
    // phones get the small image; big or sharp screens the large one
    img.src = BASE + (box.w * (window.devicePixelRatio || 1) > 1000 ? 'astronaut-1700.webp' : 'astronaut-900.webp');
    var begin = function () {
      if (done) return;
      stage.classList.add('on');
      later(function () {
        zoomed = true;
        stage.style.transition = 'transform 2.2s cubic-bezier(.65,0,.25,1)';
        visor.style.transition = 'opacity 1.1s ease-out .35s';
        stage.style.transform = zoomTransform();
        visor.style.opacity = '1';
      }, 1300);
      later(showMenu, 1300 + 2300);
    };
    (img.decode ? img.decode() : Promise.resolve()).then(begin, begin);
    later(begin, 2500); // slow network: go on anyway
  }

  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
