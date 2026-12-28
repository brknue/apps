// Turns a finished search into a PDF: the answer, its sources and what each source says. Edge, which every Windows has, does the printing.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const safe = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// Bold, italic and code, then citations as links to the source list. The text is escaped first, so nothing from a web page can become markup.
const inline = (s, known) => safe(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(?<!\*)\*([^\s*][^*]*)\*/g, '<i>$1</i>').replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\u0001/g, '<span class="flag">').replace(/\u0002/g, '</span>').replace(/\[([\d, ]+)\]/g, (all, ids) => ids.split(',').map((n) => (known.has(+n) ? `<a class="cite" href="#s${+n}">[${+n}]</a>` : `[${n.trim()}]`)).join(''));

// What a page said: every passage once, without the crumbs between them, and not more than a reader wants.
const passages = (text) => { const seen = new Set(); let n = 0; return text.split('\n').map((l) => l.trim()).filter((l) => l.length > 60 && !seen.has(l) && seen.add(l) && (n += l.length) < 1600); };

export function toHtml({ question, answer, flags = [], sources = [], found = 0, read = 0 }, date = new Date()) {
  const known = new Set(sources.map((s) => s.id)), out = []; let list = '', m;
  const close = () => { if (list) out.push(`</${list}>`); list = ''; };
  for (let line of answer.replace(/[\u0001\u0002]/g, '').split('\n')) {
    for (const f of flags) { const s = f.sentence.replace(/^(?:[-*•#]+|\d+[.)])\s+/, ''); if (s && line.includes(s)) line = line.replace(s, () => `\u0001${s}\u0002`); }
    if (!line.trim()) continue;
    if ((m = /^#{1,5}\s+(.*)/.exec(line) || /^\*\*([^*]+)\*\*:?\s*$/.exec(line))) { close(); out.push(`<h2>${inline(m[1].replace(/\*\*/g, ''), known)}</h2>`); }
    else if ((m = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)/.exec(line))) {
      const tag = m[1] ? 'ol' : 'ul'; if (list !== tag) { close(); out.push(`<${tag}>`); list = tag; }
      out.push(`<li${m[1] ? ` value="${m[1]}"` : ''}>${inline(m[2], known)}</li>`);
    } else { close(); out.push(`<p>${inline(line, known)}</p>`); }
  }
  close();
  const link = (s) => (/^https?:/.test(s.url) ? `<a href="${safe(s.url)}">${safe(s.url)}</a>` : '');
  const day = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), said = sources.map((s) => ({ ...s, said: passages(s.text || '') })).filter((s) => s.said.length);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${safe(question)}</title><style>
@page { size: A4; margin: 22mm 20mm 20mm; @bottom-left { content: "Arachne, ${day}"; font: 8pt Arial; color: #666; } @bottom-right { content: counter(page) " / " counter(pages); font: 8pt Arial; color: #666; } }
body { margin: 0; color: #16181d; font: 11pt/1.55 "Sitka Text", Georgia, serif; overflow-wrap: anywhere; }
h1 { font-size: 22pt; line-height: 1.2; margin: 0 0 3mm; text-wrap: balance; } h2 { font-size: 14pt; line-height: 1.3; margin: 8mm 0 2mm; break-after: avoid; } h3 { font: bold 9.5pt/1.4 Arial, sans-serif; margin: 5mm 0 1mm; break-after: avoid; }
p, ul, ol { margin: 0 0 3mm; orphans: 3; widows: 3; } a { color: #0b6b78; text-decoration: none; } .cite { font: 8pt Arial, sans-serif; } code { font: 9.5pt Consolas, monospace; }
.meta { font: 9pt/1.5 Arial, sans-serif; color: #5b606b; margin-bottom: 8mm; padding-bottom: 3mm; border-bottom: .5pt solid #0b6b78; }
.flag { text-decoration: underline wavy #c98500; text-decoration-thickness: .6pt; text-underline-offset: 2.5pt; } .note, .sources { font: 9pt/1.5 Arial, sans-serif; } .note { color: #8a5b00; } .sources li { margin-bottom: 2mm; break-inside: avoid; } .sources span { color: #5b606b; }
.said { break-before: page; } .said p { font: 9pt/1.5 Arial, sans-serif; color: #33363d; margin-bottom: 1.5mm; }
</style></head><body><h1>${safe(question)}</h1><p class="meta">${[day, found && `${found} pages found, ${read} opened`, sources.length && `${sources.length} sources`].filter(Boolean).join('. ')}</p>
${out.join('\n')}${flags.length ? '\n<p class="note">Underlined parts contain a number that the cited source does not. Check them before you rely on them.</p>' : ''}
${sources.length ? `<h2>Sources</h2><ol class="sources">${sources.map((s) => `<li id="s${s.id}" value="${s.id}"><b>${safe(s.title)}</b><br>${link(s)}<br><span>${safe([s.date, s.via && 'via ' + s.via].filter(Boolean).join(', '))}</span></li>`).join('')}</ol>` : ''}
${said.length ? `<section class="said"><h2>What the sources say</h2><p>The passages the answer was written from, as found on each page.</p>${said.map((s) => `<h3>[${s.id}] ${safe(s.title)}</h3>${s.said.map((l) => `<p>${safe(l)}</p>`).join('')}`).join('')}</section>` : ''}</body></html>`;
}

export async function makePdf(report) {
  const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean).map((d) => path.join(d, 'Microsoft/Edge/Application/msedge.exe')).find((f) => fs.existsSync(f));
  if (!edge) throw new Error('Microsoft Edge is needed to make a PDF, and it is not installed.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arachne-pdf-')), html = path.join(dir, 'report.html'), pdf = path.join(dir, 'report.pdf');
  try {
    fs.writeFileSync(html, toHtml(report));
    await new Promise((ok, no) => {
      const p = spawn(edge, ['--headless', '--disable-gpu', '--no-first-run', '--disable-extensions', `--user-data-dir=${path.join(dir, 'profile')}`, '--no-pdf-header-footer', '--generate-pdf-document-outline', `--print-to-pdf=${pdf}`, pathToFileURL(html).href], { stdio: 'ignore', windowsHide: true, timeout: 60000 });
      p.once('error', no); p.once('exit', ok);
    });
    if (!fs.existsSync(pdf)) throw new Error('The PDF could not be made. Try again.');
    return fs.readFileSync(pdf);
  } finally { fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch(() => {}); } // Edge lets go of its files a moment later
}
