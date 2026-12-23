/* CRB intro, shared by every brknue.github.io site:
   <script src="/apps/intro/intro.js"></script> as the first thing in <head> (not deferred,
   so the page never flashes before the intro).
   The astronaut (Apollo 11, NASA photo AS11-40-5903, public domain) appears, the view zooms
   into the helmet while the visor goes dark, then a short menu appears.
   Once per session. Skip immediately, or use ?intro to replay and ?nointro to bypass. */
(function () {
  'use strict';
  var q = location.search;
  var inside = false;
  try { inside = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (e) {}
  if ((inside && !/[?&]intro\b/.test(q)) || /[?&]nointro\b/.test(q) || window.top !== window) return;

  const forced = /[?&]intro\b/.test(q);
  if (!forced && (location.hash || matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  try { if (!forced && sessionStorage.getItem('crb.intro.seen')) return; } catch {}
  var BASE = '/apps/intro/';
  var AR = 1700 / 2350;                               // image width / height
  var VISOR = { x: 0.447, y: 0.266, rx: 0.129, ry: 0.0915 }; // visor centre and radii, as parts of the image
  var SITES = [
    ['Projects', '/Claude/'], ['Apps', '/apps/'], ['Websites', '/websites/'], ['Learning', '/learning/'],
    ['Research', '/research/'], ['Games', '/games/'], ['DIY', '/DIY/'], ['Extensions', '/extensions/'], ['Crimson', '/apps/crimson/renderer/'], ['OLLM', '/OLLM/'],
  ];
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // phones get the small picture, big or sharp screens the large one
  var fitH = Math.min(innerHeight * 0.96, innerWidth / AR * 0.96);
  var SRC = BASE + (fitH * AR * (window.devicePixelRatio || 1) > 1000 ? 'astronaut-1700.webp' : 'astronaut-900.webp');
  var pre = new Image(); pre.src = SRC;

  // Hide the page until the intro is up (this runs in <head>, before the body exists).
  var root = document.documentElement;
  root.classList.add('crb-intro');
  var css = document.createElement('style');
  css.textContent =
    'html.crb-intro{background:#000;overflow:hidden}html.crb-intro body{visibility:hidden}' +
    '#crb-intro{position:fixed;inset:0;z-index:2147483647;background:#000;visibility:visible;overflow:hidden;' +
    'font:300 16px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#fff;transition:opacity .5s}' +
    '#crb-intro.out{opacity:0;pointer-events:none}' +
    '#crb-intro .stage{position:absolute;left:50%;top:50%;transform-origin:0 0;will-change:transform,opacity;backface-visibility:hidden;opacity:0;transition:opacity .9s}' +
    '#crb-intro .stage.on{opacity:1}' +
    '#crb-intro .stage img{display:block;width:100%;height:100%;user-select:none;-webkit-user-drag:none}' +
    '#crb-intro .visor{position:absolute;border-radius:50%;background:radial-gradient(closest-side,#000 0,#000 78%,rgba(0,0,0,0) 100%);opacity:0;will-change:opacity}' +
    '#crb-intro nav{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;' +
    'padding:0 max(28px,12vw);gap:.2em;font-size:min(6.5vh,clamp(25px,6.5vw,54px));pointer-events:none}' +
    '#crb-intro nav.on{pointer-events:auto}' +
    '#crb-intro nav a{color:#fff;text-decoration:none;opacity:0;transform:translateY(10px);transition:opacity .5s,transform .5s,text-shadow .3s;outline:none}' +
    '#crb-intro nav.on a{opacity:1;transform:none}' +
    '#crb-intro nav a:hover,#crb-intro nav a:focus-visible{text-shadow:0 0 18px rgba(255,150,60,.85)}' +
    '#crb-intro nav a.go{color:#ffb070}' +
    '#crb-intro nav small{display:block;font-size:.34em;color:#777;letter-spacing:.25em;text-transform:uppercase;margin-bottom:.6em;opacity:0;transition:opacity .5s}' +
    '#crb-intro nav.on small{opacity:1}';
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
    var img = pre; img.alt = 'An Apollo 11 astronaut on the Moon';
    var visor = document.createElement('div'); visor.className = 'visor';
    stage.append(img, visor);
    var nav = document.createElement('nav'); nav.setAttribute('aria-label', 'CRB sites');
    const skip = document.createElement('button');
    skip.type='button';
    skip.textContent=({de:'Überspringen',tr:'Atla',fr:'Passer',es:'Saltar'})[document.documentElement.lang]||'Skip intro';
    skip.style.cssText='position:absolute;right:18px;top:18px;color:#fff;background:#141414;border:1px solid #444;border-radius:22px;padding:10px 18px;font:500 14px system-ui;cursor:pointer;z-index:2';
    skip.onclick=close;
    nav.inert=true;
    el.append(stage, nav, skip);
    document.body.appendChild(el);
    try { sessionStorage.setItem('crb.intro.seen','1'); } catch {}
    skip.focus({preventScroll:true});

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
      if (!zoomed) stage.style.transform = 'translate3d(' + (-box.w / 2) + 'px,' + (-box.h / 2) + 'px,0)';
    }
    // zoom: scale around the visor centre and move it to the middle of the screen,
    // far enough that the (now dark) visor covers the whole screen
    function zoomTransform() {
      var vx = VISOR.x * box.w, vy = VISOR.y * box.h;
      var s = Math.hypot(innerWidth, innerHeight) / (Math.min(VISOR.rx * box.w, VISOR.ry * box.h) * 2) * 1.25;
      return 'translate3d(' + (-vx * s) + 'px,' + (-vy * s) + 'px,0) scale(' + s + ')';
    }

    var zoomed = false, done = false, timers = [];
    function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
    function showMenu() {
      if (done) return; done = true;
      timers.forEach(clearTimeout);
      stage.style.transition = 'opacity .4s'; stage.style.opacity = '0';
      skip.hidden=true; nav.inert=false; nav.classList.add('on');
      for (var i = 0; i < links.length; i++) links[i].style.transitionDelay = (reduce ? 0 : 80 + i * 70) + 'ms';
      later(function () { links[0].focus({ preventScroll: true }); }, reduce ? 0 : 300);
    }
    function close() {
      if(el.classList.contains('out'))return;
      done=true; el.inert=true;
      timers.forEach(clearTimeout);
      el.classList.add('out');
      root.classList.remove('crb-intro');
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', fit);
      setTimeout(function () { el.remove(); css.remove(); }, 550);
    }
    function onKey(e) {
      if(e.key==='Tab'&&!done){e.preventDefault();skip.focus();return;}
      if(e.key==='Tab'&&done){
        if(e.shiftKey&&document.activeElement===links[0]){e.preventDefault();links[links.length-1].focus()}
        else if(!e.shiftKey&&document.activeElement===links[links.length-1]){e.preventDefault();links[0].focus()}
      }
      if (e.key === 'Escape') { e.preventDefault(); close(); }
    }
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', fit);
    fit();

    if (reduce) { showMenu(); return; }
    var started = false;
    var begin = function () {
      if (done || started) return; started = true;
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
    if (img.complete && img.naturalWidth) begin();
    else { img.addEventListener('load', begin); img.addEventListener('error', showMenu); }
    later(showMenu, 6000); // very slow network: go on anyway
  }

  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
