// Arachne research: plans the searches, writes the answer from the sources and checks it.
import { asPrompt, check, gather, words } from './engine.mjs';
import { ask, wake } from './model.mjs';
import { label, locate, readExif } from './photo.mjs';

const text = (maxLength) => ({ type: 'string', maxLength });
const list = (maxItems, items, minItems = 0) => ({ type: 'array', minItems, maxItems, items });
const obj = (properties) => ({ type: 'object', required: Object.keys(properties), properties });
const QUERIES = obj({ queries: list(4, text(90)) }), START = { articles: list(3, text(60)), queries: list(2, text(90)) };
const OUTLINE = (n, queries) => obj({ sections: list(n, obj({ title: text(60), ask: text(140), queries: list(queries, text(80), 1) }), n - 1) });
const GAPS = obj({ gaps: list(4, obj({ ask: text(140), queries: list(2, text(80), 1) })) });
// How much is written, from ultra short to full detail. The first three are one text, the others a report whose sections are written one by one.
const LENGTHS = [
  { max: 90, shape: 'answer in one sentence of at most 25 words, without a heading' },
  { max: 190, shape: 'answer in 2 or 3 sentences, 70 words at most, without a heading' },
  { max: 650, shape: 'start with the direct answer in one or two sentences without a heading. Then explain it under 2 to 4 short headings, 250 words at most' },
  { sections: 4, words: '100 to 170', max: 420, chars: 9000 },
  { sections: 6, words: '180 to 300', max: 700, chars: 12000 },
  { sections: 9, words: '300 to 500', max: 1200, chars: 15000 },
];
const DENSE = 'Every sentence adds a new fact that helps to answer the question. Stop when the sources have no more of them.';
const CITE = 'Put a citation such as [1] right after every fact. Use only the sources.';
// shortcut: only English and German wordings are caught, add others if the model keeps explaining instead of searching again
const LACKING = /\b(?:sources?|text|documents?)\b[^.]{0,50}\b(?:do|does|did) not\b|\bnot (?:explicitly |specifically |directly )?(?:named|stated|mentioned|specified|provided|identified)\b|\bQuellen\b[^.]{0,60}\b(?:nicht|kein\w*)\b/i;
const today = () => `Today is ${new Date().toDateString()}.`;
const bare = (sources) => sources.map(({ text: _, ...s }) => s);
const whole = (sources) => [...sources.reduce((all, s) => all.set(s.id, all.has(s.id) ? { ...s, text: `${all.get(s.id).text}\n${s.text}` } : s), new Map()).values()];

// New passages go to the end and pages keep their number, so the model reads only what is new and nothing it knows gets lost.
export function extend(sources, picked) {
  let last = Math.max(0, ...sources.map((s) => s.id));
  return [...sources, ...picked.flatMap((s) => {
    const same = sources.filter((o) => o.url === s.url), text = s.text.split('\n[…]\n').filter((t) => !same.some((o) => o.text.includes(t))).join('\n[…]\n');
    return text ? [{ ...s, text, id: same[0]?.id || ++last }] : [];
  })];
}

const TITLES = 'A title is just the name of a person, place, event or thing, such as "Marie Curie" or "1998 FIFA World Cup".';

// Sometimes the model starts with an answer and only then notes that something is missing.
export const isNote = (draft) => /^\W*MISSING\b/m.test(draft);
// The note is complete: the search line has ended, or two searches follow the bare word. After that the model only explains.
export const noteEnds = (draft) => /^\W*SEARCH\b[^\n]*\w[^\n]*\n|^\W*MISSING\W*\n+[^\n]*\w[^\n]*\n+(?!ARTICLES)[^\n]*\w[^\n]*\n/m.test(draft);

// Reads what the model wrote instead of an answer: what is still missing and where to look next.
export function nextSearch(draft) {
  const next = { step: '', list: [] }, queries = []; let label = '';
  for (const line of draft.split('\n')) {
    const m = /^\W*(MISSING|ARTICLES|SEARCH)\b\W*(.*)$/.exec(line), rest = (m ? m[2] : line.replace(/^[\s\d.)*"-]+/, '')).replace(/["*\s]+$/, ''); if (m) label = m[1];
    if (!rest && label === 'SEARCH' && queries.length) break; // an explanation follows
    if (!rest || !label) continue; // before the note there may be the start of an answer
    if (m && label === 'MISSING') next.step = rest;
    else for (const x of rest.split(/["\s]*;["\s]*/).filter((x) => x && x.length < 90).slice(0, 3)) label === 'ARTICLES' ? next.list.push({ article: x }) : queries.push(x);
  }
  next.list.push(...(next.step ? [{ ask: next.step, queries: queries.length ? queries.slice(0, 2) : [next.step] }] : queries.slice(0, 2)));
  return next;
}
// Small models repeat themselves once the sources have nothing more to give. The text ends before the line in which eight words in a row come back for the third time.
export function unpadded(text) {
  const seen = new Map(), all = [...text.matchAll(/[\p{L}\p{N}]+/gu)];
  for (let i = 0; i + 8 <= all.length; i++) {
    const key = all.slice(i, i + 8).map((m) => m[0].toLowerCase()).join(' '), n = (seen.get(key) || 0) + 1; seen.set(key, n);
    if (n > 2) return text.slice(0, text.lastIndexOf('\n', all[i].index) + 1 || all[i].index).replace(/(?:\n\s*(?:#+ .*|\*\*[^*\n]+\*\*:?))?\s*$/, '');
  }
  return text;
}
const sameFact = (a, b) => { const known = new Set(words(a)), asked = [...new Set(words(b))]; return asked.length > 0 && asked.filter((w) => known.has(w)).length >= asked.length * 0.7; };

export async function research({ question, depth, length = 2, previous }, emit, signal) {
  const t0 = performance.now(), seconds = () => (performance.now() - t0) / 1000, size = LENGTHS[length];
  const json = async (prompt, max, schema) => { try { return JSON.parse(await ask(`${today()}\nQuestion: ${question}\n\n${prompt}`, { max, schema, signal })); } catch (e) { signal.throwIfAborted(); await wake(); return {}; } }; // a garbled plan is skipped, a dead model is reported
  // Writes until the text is complete or starts to repeat itself.
  const write = async (prompt, { onText = () => {}, ...options }) => { let all = ''; return unpadded(await ask(prompt, { signal, ...options, onText: (t) => { all += t; return onText(t) || (/[.\n]/.test(t) && unpadded(all) !== all); } })); };
  if (previous) { // a follow-up such as "and in Austria?" becomes a full question
    const full = (await json(`Before that the user asked: ${previous.question}\nand got this answer: ${previous.answer}\n\nquestion: the new question in its own language, so that it can be understood without the earlier one. Replace words such as "it", "they", "there" or "the second one" with the names they stand for. If it is about something else or already complete, copy it unchanged.`, 130, obj({ question: text(300) }))).question?.trim();
    if (full && full !== question) emit('asked', { question: question = full });
  }
  let sections = [];
  const plan = async (sources) => {
    if (depth < 2 && !size.sections) {
      const { articles = [], queries = [] } = await json(`${depth ? 'steps: solve it from memory, one short sentence per step, with the names, years and numbers. Do every calculation.\n' : ''}articles: the exact titles of up to 3 English Wikipedia articles ${depth ? 'that prove these steps' : 'most likely to contain the answer, most specific first'}. ${TITLES}\nqueries: ${depth ? '2 short web search queries (3 to 7 words) for the steps you are least sure of' : '1 short web search query (3 to 7 words) from another angle'}, in English.`, depth ? 330 : 130, obj(depth ? { steps: text(500), ...START } : START));
      return [...articles.map((article) => ({ article })), ...queries];
    }
    const n = size.sections || 5;
    if (!sources) return sections = (await json(`Plan a research report that answers this question completely. Write ${n} sections that do not overlap, each about a different part of the question, the most important first. title: a short heading in the language of the question. ask: the exact question the section answers. queries: ${depth > 1 ? '2 short web search queries for it, one of them in English' : '1 short web search query for it'}.`, n * 150, OUTLINE(n, depth > 1 ? 2 : 1))).sections || [];
    return (await json(`The report has these sections:\n${sections.map((s) => `- ${s.ask}`).join('\n')}\n\nBest sources so far:\n${asPrompt(sources)}\n\nWhich facts are still missing, uncertain or contradicted? For each gap write what to find out and 2 short web search queries that were not obvious before: names, numbers, original documents, other languages. Return an empty list if nothing is missing.`, 500, GAPS)).gaps || [];
  };
  // While the deeper levels go on searching the model has nothing to do, so it answers from the first results. The checked answer then replaces this one.
  const over = new AbortController();
  const early = (sources) => {
    if (!sources.length) return;
    let held = ''; const show = (t) => { if (!over.signal.aborted) emit('text', { t }); };
    ask(`${today()}\n\n<sources>\n${asPrompt(sources)}\n</sources>\n\nQuestion: ${question}\n\nIf the sources do not contain the answer, reply only with the word MISSING. Otherwise ${LENGTHS[Math.min(length, 1)].shape}. ${CITE}`, { max: 190, signal: AbortSignal.any([signal, over.signal]), onText: (t) => {
      if (held === null) return void show(t);
      held += t; if ('MISSING'.startsWith(held.replace(/^\W+/, '').slice(0, 7))) return;
      if (!over.signal.aborted) emit('sources', { sources: bare(sources), fresh: true, draft: true }); show(held); held = null;
    } }).catch(() => {}); // the real answer reports a broken model
  };
  let web = await gather(question, { plan, emit, signal, depth, quick: !depth && !size.sections, early: depth ? early : undefined }), searchSeconds = seconds();
  const finish = (answer, flags = [], sources = []) => { web.stop(); over.abort(); emit('done', { answer, flags, thin: web.thin, found: web.found, read: web.read, seconds: seconds(), searchSeconds }); return { question, answer, flags, sources, found: web.found, read: web.read }; };

  if (!size.sections) {
    // Answers as soon as the sources allow it. If something is missing, the model names it and what to search for next instead.
    let next = { step: '', list: [] }, sources = web.sources;
    const answer = async (last) => {
      let held = '', shown = false, all = '';
      const show = () => { shown = true; over.abort(); emit('sources', { sources: bare(whole(sources)), fresh: true }); emit('text', { t: held }); };
      const { shape } = size, rules = `${CITE} ${DENSE} No tables, no source list at the end.`;
      const how = last ? `${depth ? 'Well-known facts, such as who held an office or when an event ended, may fill a small gap between the sources: write "from general knowledge" there instead of a citation. ' : ''}If the sources still do not contain the answer, say so in one sentence, then give the closest facts they do contain. Otherwise ${shape}. ${rules}`
        : depth ? `Do the sources contain every fact the answer needs? A figure for another year, place or unit than the question asks for does not count.\n\nIf yes, ${shape}. ${rules}\n\nIf no, write no answer, only these three lines:\nMISSING: the next fact to look up, as a short question with the concrete names found so far\nARTICLES: the exact titles of up to 3 English Wikipedia articles that contain the missing fact, separated by semicolons. ${TITLES}\nSEARCH: 2 short web search queries for the missing fact, separated by a semicolon\n\nYour first word decides: either the answer, or MISSING.`
          : `If the exact answer is not in the sources, do not explain what is missing. Reply only with the word MISSING and then 2 short web search queries that would find it, one per line. Otherwise ${shape}. ${rules}`;
      const draft = await write(`${today()}\n\n<sources>\n${asPrompt(sources)}\n</sources>\n\n${next.step && `The last sources were searched for this: ${next.step}\n\n`}Question: ${question}\n\n${how}`,
        { max: size.max, think: depth && 350, onText: (t) => { all += t; if (!last && noteEnds(all)) return true; if (shown) return void emit('text', { t }); held += t; if (last || !'MISSING'.startsWith(held.replace(/^\W+/, '').slice(0, 7))) show(); } });
      if (!last && (isNote(draft) || LACKING.test(draft.slice(0, 260)))) {
        next = isNote(draft) ? nextSearch(draft) : { ...next, list: [] };
        if (!next.list.length) next.list = (await json('Write 2 short web search queries that would find the exact answer.', 80, QUERIES)).queries || [];
        return null;
      }
      if (!shown) show();
      return check(draft, whole(sources));
    };
    for (let round = 1, last = depth > 1, before = ''; ; round++) {
      const reply = web.sources.length ? await answer(last) : null;
      if (reply) return finish(reply.answer, reply.flags, whole(sources));
      if (last) break;
      emit('step', { text: 'Digging deeper' });
      const { found } = web, again = sameFact(before, next.step); before = next.step; web = await web.dig(next.list); searchSeconds = seconds();
      sources = extend(sources, web.pick(10000, [next.step, ...next.list.flatMap((x) => (x.article ? [] : x.queries || x))].join(' '))); // only the words of the new searches, or passages about the steps already done win
      last = round >= (depth ? 3 : 1) || again || web.found === found || seconds() > 24;
    }
  }
  if (!web.sources.length) { emit('sources', { sources: [] }); return finish('No public source answered this. Try other words, or add a name, place or date.'); }

  // A report: every section is written from its own best passages, then the direct answer from the finished sections.
  if (!sections.length) sections = [{ title: 'Findings', ask: question }];
  const all = new Map(), jobs = [];
  for (const s of sections) {
    const own = web.pick(size.chars, `${s.title} ${s.ask}`).map((x) => { const known = all.get(x.url); const e = { ...x, id: known?.id || all.size + 1 }; all.set(x.url, known ? { ...known, text: known.text + '\n' + x.text } : e); return e; });
    if (own.length) jobs.push({ s, own, text: `\n\n## ${s.title}\n\n`, done: false });
  }
  over.abort(); emit('sources', { sources: bare([...all.values()]), fresh: true });
  // The model writes two sections at the same time, the screen shows them in order.
  let at = 0, next = 0;
  const flush = () => { for (; at < jobs.length; at++) { const j = jobs[at]; if (j.text) emit('text', { t: j.text }); j.text = ''; if (!j.done) return; } };
  const writer = async () => {
    for (let j; (j = jobs[next++]);) {
      const { s, own } = j; flush();
      const draft = await write(`${today()}\n\n<sources>\n${asPrompt(own)}\n</sources>\n\nReport question: ${question}\nYou write only the section "${s.title}", which answers: ${s.ask}\nOther sections cover: ${sections.filter((o) => o !== s).map((o) => o.title).join('; ')}. Do not repeat them.\n\nWrite ${size.words} words in short paragraphs, in the language of the report question, with the concrete names, numbers and dates. ${DENSE} ${CITE} If sources disagree, trust the newer or more official one and say what the other claims and when. If they do not answer it, say so in one sentence. No heading, no tables, no source list.`,
        { max: size.max, onText: (t) => { j.text += t; flush(); } }).catch((e) => { next = jobs.length; throw e; }); // no new section after a failure
      const c = check(draft.trim().replace(/^(.*)\n+/, (line, first) => (/^#/.test(first) || first.replace(/[*:]/g, '').trim() === s.title ? '' : line)), own);
      j.flags = c.flags; j.answer = `## ${s.title}\n\n${c.answer.trim()}`; j.done = true; flush();
    }
  };
  await Promise.all([writer(), writer()]);
  const parts = jobs.map((j) => j.answer), flags = jobs.flatMap((j) => j.flags);
  emit('step', { text: 'Writing the short answer' });
  const short = check(await ask(`${today()}\nQuestion: ${question}\n\nFacts found:\n${parts.join('\n\n')}\n\nAnswer the question directly in 2 to 5 sentences in its language, using only these facts. Keep the citation numbers such as [1] after each fact. Give the year of a figure when it is known, and use the newest figure when there are several. If part of the question stays unanswered, say which part. Do not mention a report, facts or sections.`, { max: 350, signal }), [...all.values()]);
  const answer = `${short.answer.trim()}\n\n${parts.join('\n\n')}`, cited = new Set((answer.match(/\[\d+\]/g) || []).map((c) => +c.slice(1, -1)));
  const used = [...all.values()].filter((s) => cited.has(s.id)); // of the many pages read, list the ones the report rests on
  emit('sources', { sources: bare(used) });
  return finish(answer, [...short.flags, ...flags], used);
}

export async function place({ question, depth, photo }, emit, signal) {
  const t0 = performance.now();
  const r = await locate({ image: photo.image, exif: photo.exif ? readExif(Buffer.from(photo.exif, 'base64')) : {} }, question, { ask, emit, signal, depth });
  const pin = r.map && { title: r.exact ? 'The saved location on the map' : `${label(r.best)} on the map`, url: `https://www.openstreetmap.org/?mlat=${r.map.lat}&mlon=${r.map.lon}#map=${r.exact || r.best.place ? 17 : 12}/${r.map.lat}/${r.map.lon}`, via: 'OpenStreetMap', date: '' };
  const sources = [...(r.sources || [])]; if (pin) sources.push({ ...pin, id: sources.length + 1, text: '' });
  emit('sources', { sources: bare(sources) });
  const done = (answer, flags = []) => { emit('done', { answer, flags, thin: r.thin, found: r.found || 0, read: r.read || 0, seconds: (performance.now() - t0) / 1000 }); return { question: question || 'Where was this photo taken?', answer, flags, sources, found: r.found || 0, read: r.read || 0 }; };
  const map = pin ? ` [${sources.length}]` : '';
  if (r.exact) return done(r.answer.replace('\n', `${map}\n`));
  const head = `**${r.sure.startsWith('weak') ? 'Best guess: ' : ''}${label(r.best)}**${map}\n\nEvidence: ${r.sure}.${r.others.length ? ` Also possible: ${r.others.join('; ')}.` : ''}\n\n`;
  emit('text', { t: head });
  const draft = await ask(`${r.note}\n\n${r.sources?.length ? `<sources>\n${asPrompt(r.sources)}\n</sources>\n\n` : ''}${question ? `The user asks about the photo: ${question}\n` : ''}Explain in at most 110 words what in the photo points to ${label(r.best)}, and what speaks against it if anything does.${question ? ' Then answer the user\'s question.' : ''} ${r.sources?.length ? 'Cite a source such as [1] only for facts taken from it.' : 'There are no web sources, so use no citations.'} Do not claim more certainty than the evidence. Do not describe people. No headings.`,
    { max: 380, signal, onText: (t) => emit('text', { t }) });
  const { answer, flags } = check(draft, r.sources || []);
  return done(head + answer, r.sources?.length ? flags : []);
}
