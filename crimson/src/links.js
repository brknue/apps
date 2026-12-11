'use strict';
// Links the app may open in the default browser: only CRB's own sites and GitHub pages.
const ALLOWED_HOSTS = new Set(['brknue.github.io', 'github.com']);

function isAllowed(url) {
  let u;
  try { u = new URL(String(url)); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
  if (!ALLOWED_HOSTS.has(u.hostname)) return false;
  if (u.hostname === 'github.com' && !/^\/brknue(\/|$)/i.test(u.pathname)) return false;
  return true;
}

module.exports = { isAllowed };
