'use strict';
/* Start the app. */
(function () {
  function start() {
    try {
      if (CRB.tools.length !== 124) console.warn('CrbPDF: expected 124 tools, found ' + CRB.tools.length);
      UI.init();
      window.addEventListener('unhandledrejection', function (e) { if (e.reason && e.reason.cancel) e.preventDefault(); });
    } catch (e) {
      document.getElementById('app').innerHTML = '<div class="boot">CrbPDF could not start on this browser: ' + esc(e && e.message) + '</div>';
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
