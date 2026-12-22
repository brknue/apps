// Arachne photo: works out where a picture was taken, from the location saved in the file or from what it shows.
import { asPrompt, gather, json, words } from './engine.mjs';
import { setTimeout as sleep } from 'node:timers/promises';

// ---------- what the camera saved: b starts at the TIFF header inside the photo's Exif block ----------
export function readExif(b) {
  try {
    const little = b.toString('latin1', 0, 2) === 'II';
    const u16 = (o) => (little ? b.readUInt16LE(o) : b.readUInt16BE(o)), u32 = (o) => (little ? b.readUInt32LE(o) : b.readUInt32BE(o));
    if (u16(2) !== 42) return {};
    const table = (at) => { const m = new Map(); for (let i = 0, n = Math.min(u16(at), 200); i < n; i++) { const o = at + 2 + i * 12; m.set(u16(o), { count: u32(o + 4), at: o + 8 }); } return m; };
    const text = (e) => e && b.toString('latin1', e.count > 4 ? u32(e.at) : e.at, (e.count > 4 ? u32(e.at) : e.at) + Math.min(e.count, 64)).replace(/\0[\s\S]*/, '').trim();
    const ratios = (e) => (e ? Array.from({ length: Math.min(e.count, 3) }, (_, i) => u32(u32(e.at) + i * 8) / u32(u32(e.at) + i * 8 + 4)) : []);
    const main = table(u32(4)), out = { camera: [...new Set([text(main.get(0x010f)), text(main.get(0x0110))])].filter(Boolean).join(' ') };
    if (main.has(0x8769)) out.time = text(table(u32(main.get(0x8769).at)).get(0x9003));
    if (main.has(0x8825)) {
      const gps = table(u32(main.get(0x8825).at));
      const angle = (ref, val, minus) => { const [d, m = 0, s = 0] = ratios(gps.get(val)); return (d + m / 60 + s / 3600) * (text(gps.get(ref)) === minus ? -1 : 1); };
      const lat = angle(1, 2, 'S'), lon = angle(3, 4, 'W');
      if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon)) Object.assign(out, { lat, lon }); // 0, 0 means the camera had no fix
    }
    return out;
  } catch { return {}; } // damaged or cut-off block
}

// ---------- map ----------
const NOMINATIM = 'https://nominatim.openstreetmap.org/';
const spot = (p) => (p?.lat ? { lat: +p.lat, lon: +p.lon, name: p.display_name } : null);
const addressAt = (lat, lon, signal) => json(`${NOMINATIM}reverse?format=jsonv2&accept-language=en&lat=${lat}&lon=${lon}`, signal).then(spot, () => null);
const findPlace = (q, signal) => json(`${NOMINATIM}search?format=jsonv2&accept-language=en&limit=1&q=${encodeURIComponent(q)}`, signal).then((r) => spot(r[0]), () => null);

// ---------- looking ----------
const str = (maxLength) => ({ type: 'string', maxLength });
const list = (maxItems, items, minItems = 0) => ({ type: 'array', minItems, maxItems, items });
const obj = (properties) => ({ type: 'object', required: Object.keys(properties), properties });
const LOOK = obj({ text: list(8, str(50)), names: list(6, str(40)), clues: list(5, str(80)), landmark: str(60) });
const TOWNS = obj({ towns: list(8, str(45), 8) });
const PLACES = (least) => ({ ...list(3, obj({ source: { type: 'integer' }, place: str(60), town: str(30), country: str(20) })), minItems: least });
const picture = (url) => ({ type: 'image_url', image_url: { url } });
export const label = (p) => [...new Set([p.place, p.town, p.country].join(', ').split(/\s*,\s*/).filter(Boolean))].join(', '); // models like to repeat the town in the place

const plain = (s) => ' ' + (s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) || []).join(' ') + ' ';
// Names on the signs that a page also contains. Single words can agree by chance; a whole name of several words hardly ever does.
export function sharedWords(signs, page) {
  const has = new Set(words(page)), all = plain(page);
  const found = [...new Set(signs.flatMap((t) => t.match(/\p{L}{4,}/gu) || []).map((w) => w.toLowerCase()))].filter((w) => words(w).every((t) => has.has(t)));
  return Object.assign(found, { whole: signs.some((t) => (t.match(/\p{L}{4,}/gu) || []).length > 1 && all.includes(plain(t))) });
}

// The model sometimes splits a name. The line it was read from has it whole.
export const wholeNames = (names, lines) => [...new Set(names.filter((t) => /\p{L}{3}/u.test(t)).map((n) => (/\s/.test(n.trim()) ? n : lines.find((l) => l.length <= 40 && l.split(/\s+/).includes(n)) || n)))];

// Returns either { exact, answer, map } or { note, sources, terms, found, read, thin, map }: note holds the evidence the answer is written from.
export async function locate({ image, exif }, question, { ask, emit, signal, depth }) {
  const seen = (title, text) => emit('page', { title, url: 'photo:' + title, via: 'your photo', text });
  const meta = [exif.camera && 'Camera: ' + exif.camera, exif.time && 'Taken: ' + exif.time.replace(/^(\d+):(\d+):/, '$1-$2-')].filter(Boolean).join('. ');
  if (exif.lat !== undefined) {
    const at = await addressAt(exif.lat, exif.lon, signal), point = `${exif.lat.toFixed(6)}, ${exif.lon.toFixed(6)}`;
    seen('The photo file', `Saved location ${point}. ${at?.name || ''}. ${meta}`);
    return { exact: true, map: { lat: exif.lat, lon: exif.lon }, answer: `**${at?.name || point}**\n\nThe camera saved this location inside the photo file: ${point}. Anyone who gets the original file can read it.${meta ? `\n\n${meta}.` : ''}` };
  }

  if (!image) throw new Error('This browser cannot open that photo, and it holds no saved location. Save it as JPEG and try again.');
  const see = (text, max, schema) => ask([picture(image), { type: 'text', text }], { max, schema, signal }).then(JSON.parse);
  const look = await see(`${question ? `The user asks: ${question}\n` : ''}Study this photo to find out where it was taken.\n`
    + 'text: the readable words on signs, shops, plates and monuments, exactly as written, empty if there are none.\nnames: only the proper names among those words: people, streets, shops, buildings, towns. Keep each name whole, such as first and last name together. No ordinary words.\nclues: what points to a place, such as language, architecture, landscape, road signs, vehicles, plants.\n'
    + 'landmark: the proper name of the building, square or view, only if you recognise it. Leave it empty otherwise: a description such as old street or fountain with statue is not a name.\nNever name, describe or identify people.', 500, LOOK);
  // A separate, simple question: asked together with the rest, the guesses get clearly worse.
  const { towns } = await see('Where was this photo taken? Name the 8 most likely towns or cities, best guess first, each a different town, written as "town, country". Do not identify people.', 260, TOWNS);
  look.text = look.text.filter((t) => /[\p{L}\p{N}]{2}/u.test(t)); look.names = wholeNames(look.names, look.text);
  seen('Words in the photo', look.text.join(', ') || 'None readable'); seen('Clues in the photo', look.clues.join('. '));
  const evidence = `Words readable in the photo: ${look.text.join('; ') || 'none'}\nClues: ${look.clues.join('; ')}${meta ? '\n' + meta : ''}`;
  let options = towns.map((t) => { const [town, ...rest] = t.split(/\s*,\s*/); return { place: '', town, country: rest.at(-1) || '' }; }).filter((p) => p.town);
  if (look.landmark && options[0]) options.unshift({ ...options[0], place: look.landmark });

  // Search the web for the names. A page that contains them beats every guess from looks.
  let web = null;
  if (look.names.length || look.landmark) {
    const signs = look.text.join(' ').slice(0, 160);
    web = await gather(`Where is this place? ${signs || look.landmark}`, { depth: Math.min(depth, 1), emit, signal, plan: async (sources) => (sources ? [] : [look.names.join(' ').slice(0, 90), look.landmark, `${look.landmark || look.names[0]} ${options[0]?.town || ''}`].filter(Boolean)) });
    const pages = web.pick(9000), matches = new Map(pages.map((s) => [s.id, sharedWords(look.names, `${s.title} ${s.text}`)]));
    if (pages.length) { // a name that only one or two pages share is no chance hit, so then "no place" is not a valid answer
      const found = JSON.parse(await ask(`${evidence}\nFirst guesses: ${options.map(label).join('; ')}\n\n<sources>\n${asPrompt(pages)}\n</sources>\n\nSources that contain the same names as the photo: ${[...matches].filter(([, w]) => w.length).map(([id, w]) => `[${id}] ${w.join(', ')}`).join('; ') || 'none'}\n\n`
        + 'Which places are these sources about, where this photo could have been taken? The source with the most names in common counts most, even against the first guesses. Give the source number, the exact place or street, the town and the country, best first. Return an empty list if no source fits.', { max: 260, schema: PLACES([1, 2].includes([...matches.values()].filter((w) => w.length).length) ? 1 : 0), signal }));
      const named = found.map((p) => { const s = pages.find((x) => x.id === p.source); return { ...p, words: s && sharedWords([p.town], `${s.title} ${s.text}`).length ? matches.get(s.id) : [] }; });
      options = [...named.filter((p) => p.words.length), ...options];
    }
  }
  options = [...new Map(options.reverse().map((p) => [p.town.toLowerCase(), p])).values()].reverse().slice(0, 5); // one per town, the web's version wins

  const ranked = options.map((p, i) => ({ ...p, score: (p.words?.length || 0) * 20 + (p.words?.whole ? 200 : 0) - i * 5 })).sort((a, b) => b.score - a.score), best = ranked[0];
  const proof = best.words?.whole ? 'strong: a name in the photo also stands on a page about this place' : best.words?.length ? 'medium: words in the photo also appear on a page about this place' : 'weak: this is a guess from the general look';
  let map = null;
  for (const q of new Set([label(best), `${best.town}, ${best.country}`])) { map = await findPlace(q, signal); if (map) break; await sleep(1100, undefined, { signal }); } // the map service allows one request a second
  const note = `${evidence}\nPossible places:\n${ranked.map((p) => `- ${label(p)}: ${p.words?.length ? `a web page about it contains the words ${p.words.join(', ')} from the photo` : 'a guess from the look of the photo'}`).join('\n')}\nBest match: ${label(best)}. Evidence is ${proof}.`;
  return { terms: [], found: 0, read: 0, thin: false, ...web, sources: web?.pick(9000, label(best)) || [], note, map, best, others: ranked.slice(1, 4).map(label), sure: proof };
}
