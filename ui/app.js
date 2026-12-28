import { setUp, tidy } from './writing.js';

const $ = id => document.getElementById(id);
const { bridge, CodeMirror } = window;
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

const MODES = { cpp: 'text/x-c++src', python: 'text/x-python', java: 'text/x-java' };
const EMPTY = {
  cpp: '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    int t;\n    cin >> t;\n    while (t--) {\n        \n    }\n}\n',
  python: 'import sys\ninput = sys.stdin.readline\n\nfor _ in range(int(input())):\n    pass\n',
  java: 'import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner in = new Scanner(System.in);\n        int t = in.nextInt();\n        while (t-- > 0) {\n            \n        }\n    }\n}\n',
};
const PLAY = 'M6 3.5v13l11-6.5z', PAUSE = 'M5 3.5h3.6v13H5zM11.4 3.5H15v13h-3.6z';

const saved = await bridge.start();
const mine = saved.questions, added = saved.added || [], progress = saved.progress || {};
const settings = { limit: 30, lang: 'cpp', code: true, tab: 'mine', model: 'sonnet', ...saved.settings };
let catalog = [], byId = new Map(), account = saved.account, marks = {}, next = [], span = [800, 1000], syncing = false, catalogError = '', shown = 60, around = [], signing = false;
const setCatalog = list => { catalog = list; byId = new Map(list.map(x => [x.id, x])); };
setCatalog(saved.catalog);
let q = null, running = false, loaded = false, topics = false, sending = false, wasRunning = false;

const all = () => [...mine, ...added];
const find = id => all().find(x => x.id === id) || byId.get(id);
const of = id => progress[id] ||= { ms: 0, hints: 0, tries: 0, code: {} };
const keep = () => bridge.save({ settings, progress, added });

// ---------- time ----------
const mmss = ms => { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
let last = 0, sinceSave = 0;
function drawClock() {
  if (!q) return;
  const p = of(q.id), limit = settings.limit * 60e3, left = limit - p.ms, over = limit && left < 0;
  $('clock').textContent = p.solved ? mmss(p.solved) : !limit ? mmss(p.ms) : over ? '+' + mmss(-left) : mmss(Math.ceil(left / 1000) * 1000);
  $('clock').classList.toggle('over', !!over && !p.solved);
  $('clockNote').textContent = p.solved ? 'Your time' : over ? 'over your limit' : !running && p.ms && loaded ? 'Paused' : '';
  $('playShape').setAttribute('d', running ? PAUSE : PLAY);
  $('play').setAttribute('aria-label', running ? 'Pause the timer' : 'Start the timer');
  $('play').disabled = !!p.solved || !loaded;
  $('limit').disabled = !!p.solved;
}
function run(on) { running = on && !!q && loaded && !of(q.id).solved; last = performance.now(); drawClock(); if (!running) keep(); }
setInterval(() => {
  if (!running) return;
  const now = performance.now(), step = Math.min(now - last, 2000);   // a laptop that slept doesn't count as thinking
  last = now; of(q.id).ms += step; sinceSave += step;
  if (sinceSave > 5000) { sinceSave = 0; keep(); }
  drawClock();
}, 250);

// ---------- code ----------
const editor = CodeMirror($('editor'), { lineNumbers: true, indentUnit: 4, matchBrackets: true, autoCloseBrackets: true, inputStyle: 'contenteditable' });
setUp(editor, () => settings.lang);
editor.getInputField().setAttribute('aria-label', 'Your code');
let filling = false, typing = null;
function fillEditor() {
  filling = true;
  editor.setOption('mode', MODES[settings.lang]);
  editor.setValue(of(q.id).code[settings.lang] ?? EMPTY[settings.lang]);
  editor.clearHistory();
  filling = false;
}
editor.on('change', () => {
  if (filling || !q) return;
  of(q.id).code[settings.lang] = editor.getValue(); clearMarks();
  clearTimeout(typing); typing = setTimeout(keep, 600);
});

// ---------- what is on the screen ----------
function bounds() {
  const r = $('slot').getBoundingClientRect();
  bridge.bounds(q || signing ? { x: r.x, y: r.y, width: r.width, height: r.height } : null);
}
new ResizeObserver(bounds).observe($('slot'));
new ResizeObserver(bounds).observe(document.body);
function note(text, back = false) { $('note').hidden = !text; $('note').firstElementChild.textContent = text || ''; $('noteBack').hidden = !back; $('noteX').hidden = back; bounds(); }
$('noteX').onclick = () => note('');

function drawInfo() {
  $('infoName').textContent = q.name || q.id;
  const facts = [['Difficulty', q.rating ?? 'not rated yet'], ['Time', q.time], ['Memory', q.memory], ['From', q.round && `${q.round}, ${q.id}`]];
  if (topics) facts.push(['Topics', q.topics?.join(', ') || 'none listed']);
  $('facts').replaceChildren(...facts.filter(f => f[1]).map(([a, b]) => el('div', {}, el('dt', { textContent: a }), el('dd', { textContent: b }))));
  $('topicsBtn').textContent = topics ? 'Hide topics' : 'Show topics';
}
function drawStrip() {
  $('strip').replaceChildren(...around.map(find).filter(Boolean).map(x => {
    const p = progress[x.id], b = el('button', { title: `${x.name || x.id}${p?.solved ? ', solved' : ''}`, className: p?.solved ? 'solved' : p?.ms ? 'begun' : '', onclick: () => open(x.id, around) }, el('i'));
    b.setAttribute('aria-label', b.title);
    if (q?.id === x.id) b.setAttribute('aria-current', 'true');
    return b;
  }));
}
// Our own hints where we have them. For any other question, what Codeforces itself offers: its topics, then its explanation.
function hintsOf(x) {
  if (x.hints) return x.hints;
  const t = (x.topics || []).filter(a => !a.startsWith('*'));
  return [...(t.length ? [`Codeforces files this one under: ${t.join(', ')}. Where in the question could you use ${t.length > 1 ? 'one of these' : 'that'}?`] : []),
    ...(x.tutorial ? [{ text: 'The people who made this question wrote an explanation. Careful, it gives away the whole solution.', link: x.tutorial }] : [])];
}
function drawHints() {
  const list = hintsOf(q), n = of(q.id).hints;
  $('hintList').replaceChildren(...list.slice(0, n).map((h, i) => el('li', {}, el('span', { className: 'n', textContent: i + 1 }), el('span', {}, h.text || h, ...(typeof h === 'object' ? [el('button', { textContent: 'Read the explanation', onclick: () => bridge.browser(h.link) })] : [])))));
  const b = $('hintBtn'), shown = !$('hints').hidden;
  b.disabled = !list.length;
  b.textContent = !list.length ? 'No hints for this one' : !n ? 'Give me a hint' : !shown ? `Show my hint${n > 1 ? 's' : ''}` : n < list.length ? `Next hint (${n} of ${list.length} used)` : 'That was the last hint';
  if (shown && n >= list.length) b.disabled = true;
  b.setAttribute('aria-expanded', shown);
}
function drawTries() {
  const p = of(q.id);
  $('tries').textContent = p.tries ? `${p.tries} submission${p.tries > 1 ? 's' : ''} so far` : '';
}
function result(text, kind = '', { link, next } = {}) {
  $('result').hidden = !text; $('result').className = kind; $('resultText').textContent = text || '';
  $('resultLink').hidden = !link; $('resultLink').onclick = () => bridge.browser(link === true ? null : link);
  $('nextUp').hidden = !next; $('anyway').hidden = true;
}
function setSending(on) { sending = on; $('submit').disabled = on || !!busy; $('check').disabled = on; $('submit').textContent = on ? 'Wait' : 'Submit'; }

function accountNote(t) { $('accountNote').hidden = !t; $('accountNote').textContent = t; }
function row(x, list) {
  const p = progress[x.id], m = marks[x.id], solved = p?.solved;
  const tick = '<svg viewBox="0 0 20 20"><path d="M3.5 10.5l4.5 4.5 8.5-10"/></svg>';
  const mark = solved || m?.ok ? el('span', { className: 'mark' + (solved ? '' : ' before'), innerHTML: tick }) : el('span', { className: 'mark empty' });
  const state = solved ? `${mmss(solved)}${p.hints ? `, ${p.hints} hint${p.hints > 1 ? 's' : ''}` : ''}${p.answer ? ', saw the answer' : ''}`
    : p?.ms ? `${mmss(p.ms)} so far`
    : m?.ok ? 'Solved on Codeforces' : m ? `${m.tries} ${m.tries > 1 ? 'tries' : 'try'}${m.last ? ', ' + m.last.toLowerCase() : ''}` : '';
  return el('li', {}, el('button', { className: 'open', onclick: () => open(x.id, list) }, mark, el('b', { textContent: x.name || x.id }),
    el('small', { textContent: [x.id, x.rating && `difficulty ${x.rating}`, x.round || (x.solvers && `${x.solvers.toLocaleString('en')} people solved it`)].filter(Boolean).join(' · ') }),
    el('span', { className: 'state' + (solved ? ' solved' : ''), textContent: state })));
}
function drawHome() {
  const tab = settings.tab, linked = !!account, tried = Object.entries(marks).filter(([, m]) => !m.ok).sort((a, b) => b[1].at - a[1].at).map(([id]) => id);
  $('linkBox').hidden = linked; $('linked').hidden = !linked;
  if (linked) {
    const solved = Object.values(marks).filter(m => m.ok && m.tries).length;
    $('who').replaceChildren(el('b', { textContent: account.handle }), [account.rating ? `rating ${account.rating}, ${account.rank}` : 'no rating yet', syncing ? 'reading your submissions...' : `${solved} solved, ${tried.length} tried but not solved`].join(' · '));
    $('refresh').disabled = syncing;
  }
  for (const b of $('tabs').children) { b.setAttribute('aria-selected', b.dataset.tab === tab); b.tabIndex = b.dataset.tab === tab ? 0 : -1; }
  $('filters').hidden = tab !== 'all';
  $('addedWrap').hidden = tab !== 'mine' || !added.length;

  let ids = [], say = '';
  if (tab === 'mine') {
    ids = mine.map(x => x.id);
    const n = mine.filter(x => progress[x.id]?.solved).length;
    say = n ? `${n} of ${mine.length} solved here.` : `${mine.length} questions from your practice, to solve on your own this time.`;
    $('added').replaceChildren(...[...added].reverse().slice(0, 40).map(x => row(x, added.map(a => a.id))));
  } else if (tab !== 'all' && !linked) say = 'Link your account above and this list fills itself.';
  else if (!catalog.length) say = catalogError || 'Getting the question list from Codeforces. The first time takes a few seconds.';
  else if (tab === 'next') {
    ids = next.filter(id => byId.has(id));
    say = syncing && !ids.length ? 'Reading your submissions...' : `Difficulty ${span[0]} to ${span[1]}, because ${account.rating ? `your rating is ${account.rating}` : 'you have no rating yet'}. You haven't solved any of these.`;
  } else if (tab === 'tried') {
    ids = tried.filter(find);
    say = syncing && !ids.length ? 'Reading your submissions...' : ids.length ? 'You sent code for these but none was accepted. Newest first.' : 'Nothing here. Everything you tried, you solved.';
  } else {
    const words = $('search').value.toLowerCase().split(/\s+/).filter(Boolean), r = +$('rating').value, hide = $('hideSolved').checked;
    ids = catalog.filter(x => (!r || x.rating === r) && !(hide && (marks[x.id]?.ok || progress[x.id]?.solved)) && words.every(w => x.name.toLowerCase().includes(w) || x.id.toLowerCase().startsWith(w) || x.topics.some(t => t.includes(w)))).map(x => x.id);
    say = ids.length ? `${ids.length.toLocaleString('en')} question${ids.length > 1 ? 's' : ''}, newest first.` : 'No question fits. Try fewer words or another difficulty.';
  }
  $('score').textContent = say;
  $('list').replaceChildren(...ids.slice(0, shown).map(id => row(find(id), ids)));
  $('more').hidden = ids.length <= shown;
}

// ---------- opening ----------
async function open(text, list) {
  const p = await bridge.open(text);
  if (!p) return note('That is not a Codeforces question. Paste a link to one, or type its number, like 4A.');
  run(false);
  const c = byId.get(p.id);
  q = all().find(x => x.id === p.id) || (c ? { id: c.id, name: c.name, rating: c.rating, topics: c.topics } : { id: p.id });
  signing = false;
  around = list || all().map(x => x.id);
  if (!around.includes(q.id)) around = [...around, q.id];
  if (around.length > 60) { const i = Math.max(0, Math.min(around.indexOf(q.id) - 20, around.length - 60)); around = around.slice(i, i + 60); }
  loaded = false; topics = false;
  document.body.classList.add('solving');
  for (const id of ['info', 'deck']) $(id).hidden = false;
  $('start').hidden = true; $('panel').hidden = !settings.code; $('hints').hidden = true; $('busy').hidden = false;
  $('reload').disabled = $('codeBtn').disabled = false;
  $('address').value = `codeforces.com/problemset/problem/${p.contest}/${p.index}`;
  $('address').blur();
  note(''); setBusy(''); setSending(false); closeReview(); showView('code'); answerFor = ''; $('answerBtn').disabled = $('answerTab').disabled = true;
  const done = of(q.id).solved;
  result(done ? `Accepted in ${mmss(done)}` : '', 'good', { next: true });
  fillEditor(); drawInfo(); drawStrip(); drawHints(); drawTries(); drawClock(); bounds(); editor.refresh();
}
function goHome() {
  run(false); q = null; loaded = false;
  bridge.home();
  for (const id of ['info', 'deck', 'panel', 'hints', 'busy']) $(id).hidden = true;
  $('start').hidden = false; $('reload').disabled = $('codeBtn').disabled = true; $('address').value = '';
  note(''); drawHome();
}
function nextUp() {
  const i = around.indexOf(q.id);
  const id = [...around.slice(i + 1), ...around.slice(0, i)].find(x => !progress[x]?.solved);
  if (id) open(id, around); else goHome();
}

// ---------- hints ----------
function hint() {
  const list = q && hintsOf(q);
  if (!list?.length) return;
  const p = of(q.id);
  if (!p.hints || !$('hints').hidden) p.hints = Math.min(p.hints + 1, list.length);
  $('hints').hidden = false;
  drawHints(); keep(); $('hintList').lastElementChild.scrollIntoView({ block: 'nearest' });
}
$('hintsX').onclick = () => { $('hints').hidden = true; drawHints(); };

// ---------- is it right? ----------
// checked: the last finished check, so the same code isn't checked twice
let busy = '', checked = null, marked = [];
const TITLES = { right: 'This looks right', wrong: 'This is wrong', unsure: "I'm not sure about this one" };
function clearMarks() { for (const h of marked) { editor.removeLineClass(h, 'background', 'bad-line'); editor.removeLineClass(h, 'gutter', 'bad-line-no'); } marked = []; }
function setBusy(what) {
  busy = what; $('check').textContent = what === 'check' ? 'Stop checking' : 'Check my code'; $('check').disabled = what === 'answer';
  $('submit').disabled = !!what || sending; $('answerBtn').disabled = $('answerAgain').disabled = what === 'check' || what === 'answer';
}
function closeReview() { $('review').hidden = true; clearMarks(); editor.refresh(); }
const same = (a, b) => a && a.id === b.id && a.lang === b.lang && a.code === b.code;
function claudeSetup(state) {
  const gone = state === 'missing', go = el('button', { className: 'main', textContent: gone ? 'Get Claude Code' : 'Sign in to Claude', onclick: () => bridge.claudeSetup() });
  return el('div', {}, el('p', { textContent: gone ? 'For me to read your code, this laptop needs Claude Code, a free program from Anthropic. It uses the Claude plan you already pay for.' : 'Claude Code is here, but not signed in yet.' }),
    el('p', { className: 'dim', textContent: "A window opens and shows what to do. It uses your normal browser, so signing in with Google works there. Come back here when it says Done and try again." }), el('div', { className: 'row' }, go));
}
function runsOf(t) {
  const box = (name, text) => text && el('div', {}, el('h3', { textContent: name }), el('pre', { textContent: text }));
  return el('div', { className: 'runs' }, ...[box('Input', t.input), box('Your code prints', t.got), box('It should be', t.want)].filter(Boolean));
}
function drawReview(r) {
  $('review').hidden = false; $('review').className = r.verdict; $('verdict').textContent = r.passed && r.verdict === 'right' ? 'This is right, as far as I can test' : TITLES[r.verdict];
  const lines = r.problems.map(p => {
    const jump = p.line && el('button', { textContent: `Line ${p.line}`, onclick: () => { editor.setCursor(p.line - 1, 0); editor.scrollIntoView({ line: p.line - 1, ch: 0 }, 60); editor.focus(); } });
    return el('li', {}, jump || el('span'), el('span', { textContent: [p.what, p.fix].filter(Boolean).join(' ') }));
  });
  $('reviewBody').replaceChildren(...[el('p', { textContent: r.summary }), r.idea && el('p', {}, el('b', { textContent: 'Your idea: ' }), r.idea), lines.length && el('ul', {}, ...lines), r.test && runsOf(r.test), r.time && el('p', { textContent: r.time }), r.pypy && el('p', { textContent: r.pypy }), r.next && el('p', { textContent: r.next }),
    r.claude === 'missing' || r.claude === 'signed-out' ? claudeSetup(r.claude) : r.claude && el('p', { className: 'dim', textContent: `Claude couldn't read it this time. ${r.why}` }),
    el('p', { className: 'dim', textContent: `${r.did.join(', ').replace(/^./, c => c.toUpperCase())}.${r.verdict === 'right' ? ' Only Codeforces has the final word.' : ''}${r.limit >= 0 ? ` ${Math.round(r.limit * 100)}% of your 5-hour Claude limit is used.` : ''}` })].filter(Boolean));
  $('reviewBody').scrollTop = 0; clearMarks();
  for (const p of r.problems) if (p.line) { const h = editor.addLineClass(p.line - 1, 'background', 'bad-line'); editor.addLineClass(h, 'gutter', 'bad-line-no'); marked.push(h); }
  editor.refresh(); if (r.problems[0]?.line) editor.scrollIntoView({ line: r.problems[0].line - 1, ch: 0 }, 60);
}
const mineToSend = () => {
  const code = editor.getValue(); if (code.trim() && code.trim() !== EMPTY[settings.lang].trim()) return { id: q.id, lang: settings.lang, code };
  result('Write or paste your code first.', 'bad'); return null;
};
// → the finished check, or { none: why there isn't one }
async function check() {
  if (busy === 'check') { bridge.checkStop(); return { none: 'busy' }; }
  if (!q || !loaded || busy || sending) return { none: 'busy' };
  showView('code'); const now = mineToSend(); if (!now) return { none: 'empty' };
  if (checked && same(checked, now)) { result(''); drawReview(checked.r); return checked.r; }
  closeReview(); setBusy('check'); result('Checking your code...');
  const r = await bridge.check({ ...now, model: settings.model }).catch(e => ({ error: e.message }));
  if (q?.id !== now.id) return { none: 'busy' };
  setBusy(''); result('');
  if (r.stopped) return { none: 'stopped' }; if (r.error) { result(r.error, 'bad'); return { none: 'error' }; }
  if (!r.claude) checked = { ...now, r };
  if (editor.getValue() !== now.code) { result('You changed your code while I was checking. Check it again.'); return { none: 'changed' }; }
  drawReview(r); return r;
}
$('tidy').onclick = () => { tidy(editor, settings.lang); editor.focus(); };
$('check').onclick = check; $('reviewX').onclick = closeReview;

// ---------- the answer ----------
const answerBox = CodeMirror($('answerCode'), { lineNumbers: true, readOnly: true, inputStyle: 'contenteditable' });
let answerFor = '';
function showView(v) {
  const a = v === 'answer'; $('codeView').hidden = a; $('answerView').hidden = !a; $('codeTab').setAttribute('aria-selected', !a); $('answerTab').setAttribute('aria-selected', a); (a ? answerBox : editor).refresh();
}
function answerText(...kids) { $('answerBody').replaceChildren(...kids.filter(Boolean)); }
async function showAnswer(again = false) {
  if (!q || !loaded || busy === 'answer' || busy === 'check') return;
  if ($('panel').hidden) $('codeBtn').click();
  showView('answer'); const id = q.id, lang = settings.lang, key = `${id} ${lang}`; if (answerFor === key && !again) return;
  answerFor = ''; answerBox.setValue(''); $('answerCode').hidden = $('answerCopy').hidden = $('answerAgain').hidden = true; $('answerFoot').textContent = '';
  answerText(el('p', { className: 'dim', textContent: 'Getting the answer...' })); setBusy('answer');
  const r = await bridge.answer({ id, lang, model: settings.model, again }).catch(e => ({ error: e.message }));
  if (q?.id !== id) return; setBusy(''); if (r.stopped && settings.lang !== lang) return showAnswer();
  if (r.claude === 'missing' || r.claude === 'signed-out') return answerText(claudeSetup(r.claude));
  const official = q.tutorial && el('button', { textContent: "Read Codeforces's own explanation", onclick: () => bridge.browser(q.tutorial) });
  if (r.stopped || r.error) return answerText(el('p', { textContent: r.stopped ? 'Stopped.' : r.error }), el('div', { className: 'row' }, el('button', { textContent: 'Try again', onclick: () => showAnswer(true) }), official || el('span')));
  const p = of(id); if (!p.solved) p.answer = true; keep(); answerFor = key;
  answerText(el('p', { className: 'idea', textContent: r.idea }), el('div', {}, el('h3', { textContent: 'Step by step' }), el('ol', {}, ...r.steps.map(textContent => el('li', { textContent })))), el('div', {}, el('h3', { textContent: 'Why it works' }), el('p', { textContent: r.why })), el('div', {}, el('h3', { textContent: 'Is it fast enough?' }), el('p', { textContent: r.time })), official && el('div', {}, official));
  $('answerCode').hidden = $('answerCopy').hidden = false; $('answerAgain').hidden = r.by === 'app';
  $('answerFoot').textContent = r.by === 'app' ? 'Tested on hundreds of inputs.' : { samples: 'Written by Claude. It gives the right output on the samples.', differs: "Written by Claude. Careful, its output differs from a sample, so it may be wrong.", none: 'Written by Claude and not run here, so check it.' }[r.tried];
  answerBox.setOption('mode', MODES[lang]); answerBox.setValue(r.code); answerBox.refresh(); $('answerBody').scrollTop = 0;
}
$('answerBtn').onclick = $('answerTab').onclick = () => showAnswer(); $('answerAgain').onclick = () => showAnswer(true); $('codeTab').onclick = () => showView('code');
$('answerCopy').onclick = async () => { await bridge.copy(answerBox.getValue()); $('answerCopy').textContent = 'Copied'; setTimeout(() => { $('answerCopy').textContent = 'Copy the code'; }, 1500); };

// ---------- submitting ----------
let sentAt = 0;
// Submit checks first. Right: off it goes. Anything else: you decide.
async function submit() {
  if (!q || sending || busy) return;
  const r = await check(); if (r.verdict === 'right') return sendIt();
  if (['busy', 'empty', 'changed'].includes(r.none)) return;
  if (r.none === 'stopped') result('Not sent, because you stopped the check.');
  if (r.verdict) result(r.verdict === 'wrong' ? 'Not sent. Fix it first, or send it as it is.' : 'Not sent yet. Your call.');
  $('anyway').hidden = false;
}
$('anyway').onclick = () => sendIt();
function sendIt() {
  if (!q || sending || busy) return;
  const code = editor.getValue();
  if (!code.trim() || code.trim() === EMPTY[settings.lang].trim()) return result('Write or paste your code first.', 'bad');
  setSending(true); sentAt = of(q.id).ms;
  bridge.submit({ id: q.id, lang: settings.lang, code }).catch(() => { setSending(false); result('Something went wrong here. Look at your submissions on Codeforces before you send it again.', 'bad', { link: true }); });
}
function onSubmit(m) {
  if (m.id !== q?.id) return;
  if (m.stage === 'sending' || m.stage === 'judging') { setSending(true); return result(m.text + '...'); }
  setSending(false);
  if (m.stage === 'look') { note(m.text, true); return result(m.text, 'bad'); }
  if (m.stage === 'browser') return result(m.text);
  if (m.stage === 'unknown') return result(m.text, '', { link: true });
  if (m.stage === 'error') return result(m.text, 'bad');
  const p = of(q.id);
  if (!p.solved) p.tries++;
  if (m.ok) {
    if (!p.solved) { p.solved = Math.max(sentAt, 1000); p.solvedOn = new Date().toISOString(); }
    run(false); closeReview();
    result(`Accepted in ${mmss(p.solved)}`, 'good', { link: m.link, next: true });
  } else result(m.text + '. The timer is still running.', 'bad', { link: m.link });
  if (!m.ok && !running) $('resultText').textContent = m.text + '.';
  drawTries(); drawStrip(); drawClock(); keep();
}

bridge.on((name, m) => {
  if (name === 'question' && m.id === q?.id) {
    $('busy').hidden = true;
    if (!m.found) return note(m.failed || (m.robotCheck ? 'Codeforces wants to check that you are human. Do that on the page and the question opens.' : "Codeforces doesn't show this question. It may not exist, or its contest may still be running."));
    note('');
    const known = mine.some(x => x.id === q.id);
    for (const k of ['time', 'memory', 'rating', 'round']) if (m[k]) q[k] = m[k];
    if (m.topics.length) q.topics = m.topics;
    if (!known) { q.name = m.name; if (m.tutorial) q.tutorial = m.tutorial; if (!added.includes(q)) added.push(q); if (!around.includes(q.id)) around.push(q.id); }
    drawHints();
    const first = !loaded; loaded = true; $('answerBtn').disabled = $('answerTab').disabled = false;
    drawInfo(); drawStrip(); if (first) run(true); keep();
  }
  if (name === 'working' && m.id === q?.id) { if (busy === 'answer') answerText(el('p', { className: 'dim', textContent: m.text + '...' })); else if (busy === 'check') result(m.text + '...'); }
  if (name === 'submit') onSubmit(m);
  if (name === 'catalog') { setCatalog(m.list); catalogError = m.error || ''; if (!q) drawHome(); }
  if (name === 'account') { ({ account, marks, next, level: span } = m); syncing = !!m.syncing; if (!q) drawHome(); }
  if (name === 'account-problem') accountNote(m);
  if (name === 'site' && !q) { signing = m.shown; note(m.shown ? 'Sign in with your Codeforces name and password. Google sign-in does not work here, use your browser for that.' : '', m.shown); $('noteBack').textContent = 'Not now'; bounds(); }
  if (name === 'site' && q) {
    $('noteBack').textContent = 'Back to the question';
    if (m.shown) { if (running) wasRunning = true; run(false); }
    else { if (wasRunning) { wasRunning = false; run(true); } if (!$('noteBack').hidden) note(''); }
  }
  if (name === 'command') ({ submit, check, hint, tidy: () => $('tidy').click(), timer: () => run(!running), address: () => { $('address').focus(); $('address').select(); } })[m]();
});

// ---------- buttons ----------
$('go').onsubmit = e => { e.preventDefault(); open($('address').value); };
$('home').onclick = goHome;
$('reload').onclick = () => { $('busy').hidden = false; bridge.reload(); };
$('codeBtn').onclick = () => { settings.code = $('panel').hidden; $('panel').hidden = !settings.code; $('codeBtn').setAttribute('aria-expanded', settings.code); editor.refresh(); keep(); };
$('topicsBtn').onclick = () => { topics = !topics; drawInfo(); };
$('noteBack').onclick = () => bridge.backToQuestion();
$('play').onclick = () => run(!running);
$('again').onclick = () => { const p = of(q.id); p.ms = 0; p.solved = null; p.hints = 0; p.tries = 0; p.answer = false; closeReview(); $('hints').hidden = true; result(''); drawHints(); drawTries(); drawStrip(); run(true); };
$('limit').onchange = () => { settings.limit = +$('limit').value; drawClock(); keep(); };
$('lang').onchange = () => { settings.lang = $('lang').value; if (busy) bridge.checkStop(); closeReview(); fillEditor(); keep(); if (!$('answerView').hidden) showAnswer(); };
$('model').onchange = () => { settings.model = $('model').value; checked = null; keep(); };
$('hintBtn').onclick = hint;
$('submit').onclick = submit;
$('nextUp').onclick = nextUp;
$('rating').append(...Array.from({ length: 28 }, (_, i) => el('option', { value: 800 + i * 100, textContent: `Difficulty ${800 + i * 100}` })));
for (const b of $('tabs').children) b.onclick = () => { settings.tab = b.dataset.tab; shown = 60; keep(); drawHome(); };
$('tabs').onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; const t = [...$('tabs').children], n = t[(t.indexOf(document.activeElement) + d + t.length) % t.length]; n.click(); n.focus(); };
$('search').oninput = $('rating').onchange = $('hideSolved').onchange = () => { shown = 60; drawHome(); };
$('more').onclick = () => { shown += 60; drawHome(); };
$('linkForm').onsubmit = async e => {
  e.preventDefault(); accountNote(''); $('linkBtn').disabled = true; $('linkBtn').textContent = 'Looking';
  const r = await bridge.link($('handle').value).catch(() => ({ error: 'That did not work. Try again.' }));
  $('linkBtn').disabled = false; $('linkBtn').textContent = 'Link my account';
  if (r.error) accountNote(r.error); else if (settings.tab === 'mine') { settings.tab = 'next'; keep(); if (!q) drawHome(); }
};
$('refresh').onclick = async () => { accountNote(''); const r = await bridge.sync(); if (r.error) accountNote(r.error); };
$('unlink').onclick = () => { accountNote(''); bridge.unlink(); };
$('signIn').onclick = () => { accountNote(''); bridge.signIn(); };
$('limit').value = settings.limit; $('lang').value = settings.lang; $('model').value = settings.model; $('codeBtn').setAttribute('aria-expanded', settings.code);
drawHome();
