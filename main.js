// Codeforces Practice: the real question page in the middle, with a timer, hints and a submit button around it.
const { app, BrowserWindow, WebContentsView, Menu, ipcMain, session, shell, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const cf = require('./codeforces.js');
const acc = require('./account.js');
const tests = require('./tests.js');
const runner = require('./run.js');
const claude = require('./claude.js');

app.setName('Codeforces Practice');
app.setPath('userData', process.env.CF_PRACTICE_DATA || path.join(app.getPath('appData'), 'codeforces-practice'));
app.setAppUserModelId('The5Seas.CodeforcesPractice');
if (!app.requestSingleInstanceLock()) app.exit();

const SITE = process.env.CF_PRACTICE_SITE || 'https://codeforces.com';     // the tests put a pretend site here
const POLL = +process.env.CF_PRACTICE_POLL || 3000;                         // Codeforces allows one question every two seconds
const SAVE = path.join(app.getPath('userData'), 'practice.json');
const LISTS = path.join(app.getPath('userData'), 'codeforces-lists.json');     // what Codeforces told us, can be fetched again
const QUESTIONS = JSON.parse(fs.readFileSync(path.join(__dirname, 'problems.json'), 'utf8'));

// Only the question itself: no menus, no sidebar (its tags give the topic away).
const PAGE_CSS = `body:has(.problem-statement) { background: #eef5f5 !important; }
body:has(.problem-statement) :is(#header, .menu-box, #sidebar, #footer, .second-level-menu, .lang-chooser, .button-up, .userListsFacebox, #body > br) { display: none !important; }
body:has(.problem-statement) #body { max-width: 860px !important; min-width: 0 !important; margin: 0 auto !important; padding: 18px 24px 40px !important; }
body:has(.problem-statement) #pageContent { margin: 0 !important; width: auto !important; float: none !important; }
.problem-statement { margin: 0 !important; font-size: 16px !important; line-height: 1.55 !important; color: #0c2a33 !important; }
.problem-statement pre { font-size: 14.5px !important; line-height: 1.45 !important; }`;

let win = null, question = null, site = null, current = null, siteShown = false, box = null, job = 0;
let store = { settings: {}, progress: {}, added: [], account: null };
try { store = { ...store, ...JSON.parse(fs.readFileSync(SAVE, 'utf8')) }; }
catch (e) { if (e.code !== 'ENOENT') try { fs.copyFileSync(SAVE, SAVE + '.damaged'); } catch { } }
const send = (name, data) => { if (win && !win.isDestroyed()) win.webContents.send('event', name, data); };
const wait = ms => new Promise(r => setTimeout(r, ms));

let saveTimer = null;
function writeStore() {
  clearTimeout(saveTimer); saveTimer = null;
  fs.mkdirSync(path.dirname(SAVE), { recursive: true });
  fs.writeFileSync(SAVE + '.tmp', JSON.stringify(store, null, 1)); fs.renameSync(SAVE + '.tmp', SAVE);
}

const isWeb = u => /^https?:\/\//i.test(u);
const onSite = u => { try { const h = new URL(u).host, s = new URL(SITE).host; return h === s || h.endsWith('.' + s); } catch { return false; } };

// ---------- the two pages: the question, and Codeforces's own submit page (hidden unless it needs you) ----------
function makeView() {
  const v = new WebContentsView({ webPreferences: { session: session.fromPartition('persist:codeforces'), sandbox: true, contextIsolation: true, nodeIntegration: false, disableDialogs: true, backgroundThrottling: false } });
  v.setVisible(false);
  win.contentView.addChildView(v);
  const wc = v.webContents;
  wc.on('before-input-event', keys);
  wc.on('context-menu', (_e, p) => {
    const items = [
      ...(p.selectionText.trim() ? [{ role: 'copy' }] : []),
      ...(p.isEditable ? [{ role: 'paste' }] : []),
      { label: 'Open this page in your browser', enabled: isWeb(p.pageURL), click: () => shell.openExternal(p.pageURL) },
    ];
    Menu.buildFromTemplate(items).popup({ window: win });
  });
  return v;
}
function createViews() {
  const ses = session.fromPartition('persist:codeforces');
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'clipboard-sanitized-write'));
  ses.on('will-download', e => e.preventDefault());

  question = makeView();
  const q = question.webContents;
  // The question stays where it is. Links open in your browser.
  q.setWindowOpenHandler(({ url }) => { if (isWeb(url)) shell.openExternal(url); return { action: 'deny' }; });
  q.on('will-navigate', e => { if (question.found) { e.preventDefault(); if (isWeb(e.url)) shell.openExternal(e.url); } });
  q.on('dom-ready', async () => {
    q.insertCSS(PAGE_CSS).catch(() => { });
    if (!current || question.failed) return;
    const id = current.id;
    const info = await q.executeJavaScript(cf.inPage(cf.readQuestion)).catch(() => null);
    if (!info || current?.id !== id) return;
    question.found = info.found;
    send('question', { id, ...info });
  });
  q.on('did-fail-load', (_e, code, desc, _url, main) => {
    if (!main || code === -3 || !current) return;
    question.failed = true;
    send('question', { id: current.id, found: false, failed: code === -106 || code === -105 ? "You're offline, so the question can't load. Your code and timer are safe." : `Codeforces didn't answer (${desc}). Try again in a moment.` });
  });
  q.on('render-process-gone', () => { if (current) send('question', { id: current.id, found: false, failed: 'The page crashed. Press reload.' }); });

  site = makeView();
  const s = site.webContents;
  s.setWindowOpenHandler(({ url }) => { if (isGoogle(url)) noGoogle(); else if (onSite(url)) s.loadURL(url).catch(() => { }); else if (isWeb(url)) shell.openExternal(url); return { action: 'deny' }; });
  s.on('will-redirect', e => { if (e.isMainFrame && isGoogle(e.url)) { e.preventDefault(); noGoogle(); } });
  s.on('will-navigate', e => { if (isGoogle(e.url)) { e.preventDefault(); noGoogle(); } });
  s.on('did-navigate', (_e, url) => site.moved?.(url));
}
// Google blocks its sign-in inside every app with a built-in browser. Say so right away, before he types anything.
const isGoogle = u => { try { return new URL(u).hostname === (process.env.CF_PRACTICE_GOOGLE || 'accounts.google.com'); } catch { return false; } };
function noGoogle() { site.moved = null; showSite(false); send('account-problem', "Google doesn't allow its sign-in inside an app like this one. You don't need it: type your Codeforces username above, and Submit opens Codeforces in your own browser, where you're already signed in."); }
function place() {
  for (const [v, on] of [[question, !siteShown], [site, siteShown]]) {
    if (box && on) v.setBounds(box);
    v.setVisible(!!box && on);
  }
}
function showSite(on) { siteShown = on; if (!on && !current) box = null; place(); send('site', { shown: on }); }

function openQuestion(p) {
  current = p; job++; checking?.abort(); question.failed = question.found = false;
  showSite(false);
  question.webContents.stop();
  question.webContents.loadURL(`${SITE}/problemset/problem/${p.contest}/${p.index}`).catch(() => { });   // failures arrive in did-fail-load
}

// ---------- sending code ----------
const look = () => site.webContents.executeJavaScript(cf.inPage(cf.readSubmitPage)).catch(() => null);
// Codeforces allows one question every two seconds, so they wait in line.
let line = Promise.resolve();
function ask(method, params = {}) {
  const mine = line.then(async () => {
    const r = await session.fromPartition('persist:codeforces').fetch(`${SITE}/api/${method}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(60000) });
    const j = await r.json();
    if (j.status !== 'OK') throw Object.assign(new Error(j.comment || 'no answer'), { said: j.comment || '' });
    return j.result;
  });
  line = mine.catch(() => { }).then(() => wait(Math.min(POLL, 2100)));
  return mine;
}
const api = (handle, count) => ask('user.status', { handle, from: 1, count });

// ---------- your account and the question list (public, no password) ----------
let lists = { catalog: [], catalogAt: 0, marks: {}, marksAt: 0 };
try { lists = { ...lists, ...JSON.parse(fs.readFileSync(LISTS, 'utf8')) }; } catch { }
function writeLists() { fs.mkdirSync(path.dirname(LISTS), { recursive: true }); fs.writeFileSync(LISTS + '.tmp', JSON.stringify(lists)); fs.renameSync(LISTS + '.tmp', LISTS); }
function tellAccount(extra = {}) {
  const a = store.account, all = a ? acc.twins(lists.catalog, lists.marks) : {};
  send('account', { account: a, marks: all, level: acc.level(a?.rating), next: a && lists.marksAt ? acc.suggest(lists.catalog, all, a.rating).map(p => p.id) : [], ...extra });
}
const failed = e => e.said ? `Codeforces said: ${e.said}` : "Codeforces didn't answer. Check your internet and try again.";

async function loadCatalog() {
  if (lists.catalog.length && Date.now() - lists.catalogAt < 12 * 3600e3) return;
  try {
    lists.catalog = acc.slim(await ask('problemset.problems')); lists.catalogAt = Date.now(); writeLists();
    send('catalog', { list: lists.catalog }); tellAccount();
  } catch (e) { if (!lists.catalog.length) send('catalog', { list: [], error: failed(e) }); }
}
async function link(text) {
  const handle = acc.handleOf(text);
  if (!handle) return { error: 'Type your Codeforces username, or paste the link to your profile.' };
  let u;
  try { [u] = await ask('user.info', { handles: handle }); }
  catch (e) { return { error: /not found/i.test(e.said || '') ? `Codeforces has no account called ${handle}. Check the spelling.` : failed(e) }; }
  if (store.account?.handle !== u.handle) { lists.marks = {}; lists.marksAt = 0; }
  store.account = { handle: u.handle, rating: u.rating || null, rank: u.rank || null };
  writeStore(); tellAccount({ syncing: true });
  return sync();
}
async function sync() {
  const a = store.account; if (!a) return {};
  tellAccount({ syncing: true });
  try {
    const [u] = await ask('user.info', { handles: a.handle });
    const subs = await api(a.handle, 100000);
    if (store.account?.handle !== a.handle) return {};      // unlinked or changed meanwhile
    Object.assign(store.account, { rating: u.rating || null, rank: u.rank || null });
    lists.marks = acc.marks(subs); lists.marksAt = Date.now(); writeLists(); writeStore(); tellAccount();
    return {};
  } catch (e) { tellAccount(); return { error: failed(e) }; }
}
// Sign in on Codeforces's own page. That links the account too.
function signIn() {
  showSite(true);
  site.moved = url => {
    if (/\/enter\b/.test(new URL(url).pathname)) return;
    site.webContents.once('dom-ready', async () => {
      const page = await look();
      if (!page?.handle) return;
      site.moved = null; showSite(false);
      const r = await link(page.handle);
      if (r.error) send('account-problem', r.error);
    });
  };
  site.webContents.loadURL(`${SITE}/enter?back=${encodeURIComponent('/problemset')}`).catch(() => { });
}

async function submit({ id, lang, code }) {
  const p = cf.parse(id), mine = ++job, tell = x => { if (mine === job) send('submit', { id, ...x }); };
  const stale = () => mine !== job;
  if (!p) return;
  if (Buffer.byteLength(code) > 65536) return tell({ stage: 'error', text: 'That is over 64 KB, more than Codeforces accepts.' });
  tell({ stage: 'sending', text: 'Sending' });
  site.moved = null;
  const target = `${SITE}/problemset/submit/${p.contest}/${p.index}`;
  try { await site.webContents.loadURL(target); }
  catch (e) { if (!/ERR_ABORTED/.test(e.message)) return tell({ stage: 'error', text: "Couldn't reach Codeforces, so nothing was sent. Check your internet and submit again." }); }
  const page = await look();
  if (stale()) return;
  // Not signed in here (Google never allows that inside an app), or a check for humans: your own browser does it.
  if (!page?.form) return throughBrowser(p, target, code, lang, tell, stale);
  if (!store.account && page.handle) link(page.handle);
  const choice = cf.pickLang(lang, page.langs);
  if (!choice) return tell({ stage: 'error', text: 'Codeforces has no entry for that language right now. Nothing was sent.' });

  // Remember the newest submission, so the next one is certainly ours.
  let before = 0, known = true;
  try { before = (await api(page.handle, 1))[0]?.id || 0; } catch { known = false; }
  if (stale()) return;

  let sent = false;
  const gone = new Promise(resolve => {
    site.moved = url => {
      if (!/\/(status|my)\b/.test(new URL(url).pathname)) return;
      site.moved = null; sent = true; resolve();
      if (stale()) return;
      showSite(false);
      judge(id, page.handle, before, known, tell, stale);
    };
  });
  await site.webContents.executeJavaScript(cf.inPage(cf.fillForm, code, choice.value, !page.robotCheck), true).catch(() => { });
  if (page.robotCheck) { showSite(true); return tell({ stage: 'look', text: 'Your code is filled in. Codeforces wants to check that you are human, so press Submit on the page yourself.' }); }
  await Promise.race([gone, wait(12000)]);
  if (sent || stale()) return;
  const after = await look();
  if (sent || stale()) return;
  if (after?.errors.length) { site.moved = null; return tell({ stage: 'error', text: 'Codeforces said: ' + after.errors[0] }); }
  showSite(true);
  tell({ stage: 'look', text: 'Codeforces is waiting for something. Your code is filled in, so finish it on the page.' });
}

// Your code is copied and the submit page opens in your own browser, where you're signed in. The result is public, so we can still show it.
async function throughBrowser(p, target, code, lang, tell, stale) {
  const a = store.account; let before = 0, known = false;
  if (a) try { before = (await api(a.handle, 1))[0]?.id || 0; known = true; } catch { }
  if (stale()) return;
  await clipboard.writeText(code);
  shell.openExternal(target);
  const how = 'Your code is copied and Codeforces is open in your browser. Paste it there (Ctrl+V)' + (lang === 'python' ? ', pick PyPy 3 as the language' : '') + ' and press Submit.';
  if (!known) return tell({ stage: 'browser', text: `${how} ${a ? "Codeforces isn't telling me your results right now, so look there." : 'To see the result here too, link your username on the start screen.'}` });
  tell({ stage: 'browser', text: `${how} The result will show up here.` });
  return judge(p.id, a.handle, before, true, tell, stale, true);
}

async function judge(id, handle, before, known, tell, stale, browser = false) {
  if (!browser) tell({ stage: 'judging', text: 'Sent. Waiting for the judge' });
  if (!known) return tell({ stage: 'unknown', text: "Sent, but Codeforces isn't telling me the result. Look at your submissions there." });
  let misses = 0;
  for (const end = Date.now() + (browser ? 30 : 5) * 60e3; Date.now() < end;) {
    await wait(browser ? POLL * 2 : POLL);
    if (stale()) return;
    let list;
    try { list = await api(handle, 5); misses = 0; } catch { if (++misses > 10) break; continue; }
    if (stale()) return;
    const p = cf.parse(id);
    const fresh = list.filter(s => s.id > before);
    const sub = fresh.find(s => s.problem.contestId === p.contest && s.problem.index === p.index) || (browser ? null : fresh.at(-1));
    if (!sub) continue;
    const v = cf.verdict(sub);
    if (v.done && store.account?.handle.toLowerCase() === handle.toLowerCase()) {
      const m = lists.marks[id] ||= { ok: false, tries: 0, name: sub.problem.name };
      m.tries++; m.at = sub.creationTimeSeconds; m.ok ||= v.ok; m.last = v.ok ? '' : cf.WORDS[sub.verdict] || 'Not accepted';
      writeLists(); tellAccount();
    }
    if (v.done) return tell({ stage: 'verdict', ...v, link: `${SITE}/problemset/submission/${sub.contestId || p.contest}/${sub.id}` });
    tell({ stage: 'judging', text: v.text });
  }
  tell({ stage: 'unknown', text: browser ? 'I stopped waiting, because no new submission showed up. Press Submit to try again.' : 'The judge is taking very long. Look at your submissions on Codeforces.' });
}

// ---------- checking your code, and the answers ----------
const RUNS = path.join(app.getPath('userData'), 'run'), ASK = path.join(app.getPath('userData'), 'claude'), WROTE = path.join(app.getPath('userData'), 'answers.json');
const ANSWERS = JSON.parse(fs.readFileSync(path.join(__dirname, 'answers.json'), 'utf8'));
const NAME = { cpp: 'C++ (g++ 14, C++20)', python: 'Python 3', java: 'Java' };
const cut = (s, n = 1500) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n) + '\n...' : s; };
let checking = null;

async function taskOf(id) {
  if (current?.id !== id || !question.found) return { error: 'The question is still loading. Try again in a moment.' };
  const t = await question.webContents.executeJavaScript(cf.inPage(cf.readTask)).catch(() => null);
  if (!t) return { error: "I can't read the question right now. Press reload and try again." };
  if (t.live) return { error: 'This contest is still running, and Codeforces forbids AI help until it ends. Come back when it is over.' };
  return t;
}
const limitMs = t => { const m = t.text.match(/time limit per test\D{0,4}([\d.]+)/i); return (m ? +m[1] : 2) * 1000; };
const asTask = t => `<question>\n${t.text}\n</question>\n<samples>\n${t.samples.map((s, i) => `Input ${i + 1}:\n${s.input}Output ${i + 1}:\n${s.output}`).join('\n')}\n</samples>`;

// First run it, then let Claude read it. A failed run always wins over an opinion.
async function check({ id, lang, code, model }, say, signal) {
  const t = await taskOf(id); if (t.error) return t;
  const r = { verdict: 'unsure', problems: [], test: null, did: [] }, seen = [], limit = limitMs(t), slow = lang === 'python' ? Math.max(limit * 5, 8000) : lang === 'java' ? limit * 3 + 1000 : Math.max(limit * 1.5, limit + 1000);      // a busy laptop gets more time, and normal Python is several times slower than the PyPy on Codeforces
  let bad = null;      // the line where it stops
  say(lang === 'python' ? 'Starting your code' : 'Compiling your code');
  const b = await runner.build(lang, code, RUNS, signal); if (b.stopped) return { stopped: true };
  if (b.ok === false) { r.verdict = 'wrong'; r.kind = 'start'; bad = { line: b.line, what: b.text, fix: '' }; r.did.push(lang === 'python' ? 'Python could not start it' : 'it does not compile'); seen.push(`The code does not ${lang === 'python' ? 'start' : 'compile'}. First error${b.line ? `, line ${b.line}` : ''}: ${b.text}`); }
  if (b.none) seen.push(`The app has no ${NAME[lang]} here, so the code was not run.`); else if (b.warn) seen.push(`Compiler warnings:\n${b.warn}`);
  const run = async x => { const o = await b.run(x, slow); if (o.crashed) { const k = runner.crash(lang, o); o.err = k.text; if (k.line) bad ??= { line: k.line, what: k.text.replace(/ \(line \d+\)$/, ''), fix: '' }; } if (!o.failed) return o; b.ok = null; return { ...o, stopped: signal.aborted, out: '', cant: true }; };

  if (b.ok && !t.interactive) {
    let good = 0;
    for (const [i, s] of t.samples.entries()) {
      say(`Running sample ${i + 1} of ${t.samples.length}`);
      const o = await run(s.input); if (signal.aborted) return { stopped: true }; if (o.cant) { seen.push('Windows did not let the compiled program start, so the code was not run.'); break; }
      if (o.crashed || o.slow) { r.verdict = 'wrong'; r.test = { input: cut(s.input), want: cut(s.output), got: o.slow ? `Nothing after ${(slow / 1000).toFixed(1)} seconds` : `It crashed. ${cut(o.err, 300)}`.trim(), ran: true }; seen.push(`Sample ${i + 1}: ${r.test.got}`); break; }
      const ok = runner.same(o.out, s.output); if (ok) good++; else r.differs ??= { input: cut(s.input), want: cut(s.output), got: cut(o.out) || 'Nothing', ran: true };
      seen.push(`Sample ${i + 1}: ${ok ? 'the output matches.' : `the output is different. It printed:\n${cut(o.out)}`}`);
    }
    if (b.ok) r.did.push(`${good} of ${t.samples.length} samples match`);
    if (b.ok && r.verdict !== 'wrong' && tests.has(id)) {
      say('Trying hundreds of other inputs');
      const x = await tests.tryAll(id, run, n => say(`Passed ${n.toLocaleString('en')} tests so far`)); if (x.stopped || signal.aborted) return { stopped: true };
      if (x.fail) {
        const f = x.fail; r.verdict = 'wrong';
        r.test = { input: cut(f.input, 700), want: f.kind === 'slow' ? `an answer within ${limit / 1000} s` : f.want ? cut(f.want, 700) : '', got: f.kind === 'slow' ? `Nothing after ${(slow / 1000).toFixed(1)} seconds` : f.kind === 'crash' ? `It crashed. ${cut(f.got, 300)}`.trim() : cut(f.got, 700), ran: true };
        const why = { slow: 'too slow on a big input', crash: 'crashes', wrong: 'wrong output', extra: 'prints more than it should', leftover: 'right when the last test runs alone, wrong after the test before it: something is not reset between tests' }[f.kind];
        r.did.push(x.passed ? `failed after passing ${x.passed.toLocaleString('en')} other test${x.passed === 1 ? '' : 's'}` : 'failed my very first test'); seen.push(`The app's own tests: failed after ${x.passed} passed. ${why}.\nInput:\n${r.test.input}\nRight:\n${r.test.want}\nThe code gave:\n${r.test.got}`); r.kind = f.kind;
      } else { r.passed = x.passed; if (r.differs) r.did[0] = 'samples are fine, several answers are allowed'; r.did.push(`passed ${x.passed.toLocaleString('en')} other tests, the biggest in ${(x.ms / 1000).toFixed(1)} s`); seen.push(`The app's own tests: all ${x.passed} passed, big inputs included. The slowest took ${(x.ms / 1000).toFixed(1)} s.`);
        if (x.ms > limit && lang === 'python') { r.pypy = `Your slowest test took ${(x.ms / 1000).toFixed(1)} s with normal Python, and the limit is ${limit / 1000} s. Choose PyPy 3 on Codeforces, it's usually several times faster.`; seen.push(r.pypy); } }
    }
  }
  const tested = r.verdict === 'wrong' || r.passed;
  const plain = () => (r.verdict === 'wrong' ? { start: lang === 'python' ? "Python can't start this code, so it never gets to your idea." : "It doesn't compile, so Codeforces would reject it right away.", slow: "It's too slow. On a big input it doesn't finish in time.", crash: 'It crashes on this input.', leftover: 'One test alone is fine, but after another test it goes wrong. Something isn\'t reset between tests.', extra: 'It prints more than it should.' }[r.kind] || 'It gives a wrong answer on this input.' : r.passed ? 'It passed every test I have, the big ones too.' : r.differs ? "Your output differs from the sample. That's only fine if the question accepts several answers." : 'The samples match, but that alone proves little.');

  say('Claude is reading your code');
  const known = ANSWERS[id] ? `\n<a_right_solution note="for you only, don't show it">\n${ANSWERS[id].idea}\n${lang === 'python' ? ANSWERS[id].python : ANSWERS[id].code}</a_right_solution>` : '';
  const numbered = code.replace(/\r/g, '').split('\n').map((l, i) => `${i + 1}| ${l}`).join('\n');
  let ask = `${asTask(t)}${known}\n<his_code language="${NAME[lang]}">\n${numbered}\n</his_code>\n<runs>\n${seen.join('\n') || 'The code was not run.'}\n</runs>`, c = null;
  for (let round = 0; round < 2; round++) {
    c = await claude.ask({ system: claude.REVIEW, input: ask, model, folder: ASK, signal }); if (c.stopped || signal.aborted) return { stopped: true };
    if (!c.json) break;
    const x = c.json.test; if (c.json.verdict !== 'wrong' || r.verdict === 'wrong' || !b.ok || !x?.input || t.interactive) break;
    say('Trying the input that Claude says breaks it');
    const o = await run(String(x.input).trimEnd() + '\n'); if (signal.aborted) return { stopped: true }; if (o.cant) break;
    const got = o.slow ? `Nothing after ${(slow / 1000).toFixed(1)} seconds` : o.crashed ? `It crashed. ${cut(o.err, 300)}`.trim() : cut(o.out, 700).trim() || 'Nothing';
    c.ran = { input: cut(x.input, 700), want: cut(x.expected, 700), got, ran: true };
    if (o.slow || o.crashed || !runner.same(o.out, x.expected)) { c.broke = true; break; }
    c.refuted = true; ask += `\n<another_run>\nYou said this input breaks the code:\n${x.input}\nThe app ran it. The code printed exactly what you expected:\n${o.out}\nSo that was not it. Look again and answer once more.\n</another_run>`;
    if (!round) say('That input was fine. Claude is looking again');
  }
  r.limit = c.limit;
  if (!c.json) return { ...r, verdict: r.passed ? 'right' : r.verdict, summary: plain(), problems: bad ? [bad] : [], test: r.test || r.differs || null, claude: c.state || 'error', why: c.error || '' };
  const j = c.json, s = v => (typeof v === 'string' ? v.trim() : ''), said = ['right', 'wrong', 'unsure'].includes(j.verdict) ? j.verdict : 'unsure';
  r.did.push('Claude read it'); r.summary = s(j.summary); r.time = s(j.time); r.next = s(j.next); r.idea = s(j.idea);
  r.problems = (Array.isArray(j.problems) ? j.problems : []).slice(0, 10).map(p => ({ line: Number.isInteger(p?.line) && p.line > 0 && p.line <= code.split('\n').length ? p.line : null, what: s(p?.what), fix: s(p?.fix) })).filter(p => p.what);
  if (r.verdict === 'wrong') { if (said !== 'wrong') { r.summary = plain(); r.problems = []; r.idea = ''; }
    if (bad && !r.problems.some(p => p.line === bad.line)) r.problems.unshift(bad); r.problems.sort((x, y) => (x.line ?? 1e9) - (y.line ?? 1e9)); }
  else if (r.passed) { r.verdict = said === 'wrong' ? 'unsure' : 'right'; if (said !== 'right') r.summary = `It passed all ${r.passed.toLocaleString('en')} tests here. Claude still has a doubt: ${r.summary}`; r.test = c.broke ? c.ran : null; }
  else if (said === 'wrong') { r.verdict = c.broke || !b.ok ? 'wrong' : 'unsure'; r.test = c.ran || (j.test?.input ? { input: cut(j.test.input, 700), want: cut(j.test.expected, 700), got: '' } : null); if (c.refuted && !c.broke) { r.summary = `Claude thinks it's wrong, but your code got its example right. ${r.summary}`; } }
  else { r.verdict = said; if (said === 'right' && r.differs) r.did.push('the sample differs, but several answers are allowed'); if (said === 'unsure') r.test = r.differs || null; }
  return r;
}

let wrote = null;
async function answer({ id, lang, model, again }, say, signal) {
  if (ANSWERS[id] && lang === 'cpp') return { ...ANSWERS[id], by: 'app' };
  if (ANSWERS[id] && lang === 'python') return { ...ANSWERS[id], code: ANSWERS[id].python, by: 'app' };
  if (!wrote) { try { wrote = JSON.parse(fs.readFileSync(WROTE, 'utf8')); } catch { wrote = {}; } }
  const key = `${id} ${lang}`; if (wrote[key] && !again) return wrote[key];
  const t = await taskOf(id); if (t.error) return t;
  const known = ANSWERS[id] ? `\n<a_right_solution language="C++">\n${ANSWERS[id].code}</a_right_solution>` : ''; let input = asTask(t) + known, a = null;
  for (let round = 0; round < 2; round++) {
    say(round ? 'The first try failed a sample. Claude is fixing it' : 'Claude is solving it. Hard ones can take a few minutes');
    const c = await claude.ask({ system: claude.SOLVE.replace('LANGUAGE', NAME[lang]), input, model, folder: ASK, signal }); if (c.stopped || signal.aborted) return { stopped: true };
    if (!c.json) return a || { claude: c.state || 'error', error: c.error || '' };
    const s = v => (typeof v === 'string' ? v.trim() : ''), code = s(c.json.code).replace(/^```\w*\n|\n?```$/g, '') + '\n'; if (code.length < 20) return { error: 'Claude gave no program this time. Try again.' };
    a = { idea: s(c.json.idea), steps: (Array.isArray(c.json.steps) ? c.json.steps : []).map(s).filter(Boolean).slice(0, 8), why: s(c.json.why), time: s(c.json.time), code, by: 'Claude', tried: 'none' };
    if (t.interactive || !runner.harmless(lang, code)) break;
    say('Trying the answer on the samples');
    const b = await runner.build(lang, code, RUNS, signal); if (b.stopped) return { stopped: true }; if (b.none) break;
    let bad = b.ok ? '' : `It doesn't compile: ${b.text}`;
    if (b.ok) for (const x of t.samples) { const o = await b.run(x.input, limitMs(t) * (lang === 'python' ? 5 : 1.5) + 500); if (signal.aborted) return { stopped: true }; if (o.failed) { bad = null; break; } if (o.crashed || o.slow || !runner.same(o.out, x.output)) { bad = `On this input:\n${x.input}it gave:\n${o.slow ? 'nothing in time' : o.crashed ? 'a crash. ' + runner.crash(lang, o).text : o.out}\nThe sample says:\n${x.output}`; break; } }
    if (bad === null) break;
    a.tried = bad ? 'differs' : 'samples'; if (!bad) { if (tests.has(id)) { const x = await tests.tryAll(id, i => b.run(i, 6000)); if (x.fail) a.tried = 'differs'; } break; }
    input += `\n<your_last_program>\n${code}</your_last_program>\n<what_happened>\n${cut(bad, 3000)}\n</what_happened>\nIf the question accepts several answers and yours is a right one, answer with the same program again. Otherwise fix it.`;
  }
  wrote[key] = a; for (const k of Object.keys(wrote).slice(0, -300)) delete wrote[k];
  fs.writeFileSync(WROTE + '.tmp', JSON.stringify(wrote)); fs.renameSync(WROTE + '.tmp', WROTE);
  return a;
}
// The last check, on this computer only, so a wrong one can be looked into.
const LOG = path.join(__dirname, 'logs', 'last-check.json');
function note(q, r) { try { fs.mkdirSync(path.dirname(LOG), { recursive: true }); fs.writeFileSync(LOG, JSON.stringify({ at: new Date().toString(), ...q, result: r }, null, 1)); } catch { } }
// One job at a time: a new one, or another question, stops the last.
async function work(what, q) {
  checking?.abort(); const mine = checking = new AbortController(), p = cf.parse(q?.id); if (!p) return { error: 'Open a question first.' };
  q = { id: p.id, lang: NAME[q.lang] ? q.lang : 'cpp', code: String(q.code || '').slice(0, 65536), model: q.model, again: !!q.again };
  const say = text => { if (!mine.signal.aborted) send('working', { id: q.id, text }); };
  try { const r = await what(q, say, mine.signal); if (what === check && !r.stopped) note(q, r); return mine.signal.aborted ? { stopped: true } : r; }
  catch (e) { return mine.signal.aborted ? { stopped: true } : { error: `Something went wrong here: ${e.message}` }; }
  finally { if (checking === mine) checking = null; }
}

// ---------- the window ----------
function keys(e, k) {
  if (k.type !== 'keyDown') return;
  const mod = k.control || k.meta;
  const cmd = mod && !k.alt && !k.shift ? { enter: 'submit', h: 'hint', ' ': 'timer', l: 'address' }[k.key.toLowerCase()] : null;
  if (k.alt && k.shift && !mod && k.code === 'KeyF') { e.preventDefault(); send('command', 'tidy'); }
  else if (mod && k.shift && !k.alt && k.key === 'Enter') { e.preventDefault(); send('command', 'check'); }
  else if (cmd) { e.preventDefault(); if (cmd === 'address' || cmd === 'hint') win.webContents.focus(); send('command', cmd); }
  else if (k.key === 'F5') { e.preventDefault(); reload(); }
}
function reload() { if (siteShown) site.webContents.reload(); else if (current) openQuestion(current); }

function createWindow() {
  win = new BrowserWindow({
    ...(store.window || { width: 1360, height: 880 }), minWidth: 900, minHeight: 560, backgroundColor: '#08262f', title: 'Codeforces Practice', autoHideMenuBar: true, show: false,
    icon: path.join(__dirname, process.platform === 'win32' ? 'app.ico' : 'app.png'),
    webPreferences: { preload: path.join(__dirname, 'preload-ui.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  win.setMenu(null);
  win.webContents.on('before-input-event', keys);
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  createViews();
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.on('close', () => { store.window = win.getNormalBounds(); writeStore(); });
  win.on('closed', () => { win = null; app.quit(); });
}

const fromUi = e => win && e.sender === win.webContents;
const handle = (ch, fn) => ipcMain.handle(ch, (e, ...a) => { if (!fromUi(e)) throw new Error('not allowed'); return fn(...a); });
handle('start', () => {
  setTimeout(() => { tellAccount(); loadCatalog(); if (store.account && Date.now() - lists.marksAt > 10 * 60e3) sync(); }, 0);
  return { questions: QUESTIONS, ...store, catalog: lists.catalog };
});
handle('link', link);
handle('sync', sync);
handle('unlink', () => { store.account = null; lists.marks = {}; lists.marksAt = 0; writeStore(); writeLists(); tellAccount(); });
handle('sign-in', signIn);
handle('open', text => { const p = cf.parse(text); if (p) openQuestion(p); return p; });
handle('home', () => { current = null; job++; checking?.abort(); question.webContents.stop(); showSite(false); });
handle('reload', reload);
handle('submit', submit);
handle('check', q => work(check, q));
handle('check-stop', () => { checking?.abort(); });
handle('answer', q => work(answer, q));
handle('claude-setup', () => claude.setUp());
handle('copy', text => clipboard.writeText(String(text)));
handle('back-to-question', () => { site.moved = null; showSite(false); });
handle('browser', what => shell.openExternal(what && onSite(what) ? what : `${SITE}/submissions`));
handle('save', part => {
  for (const k of ['settings', 'progress', 'added']) if (part[k]) store[k] = part[k];
  saveTimer ||= setTimeout(writeStore, 800);
});
ipcMain.on('bounds', (e, b) => {
  if (!fromUi(e)) return;
  box = b && { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
  place();
});

app.on('second-instance', () => { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); });
app.whenReady().then(createWindow);
app.on('will-quit', () => { checking?.abort(); if (saveTimer) writeStore(); });
app.on('window-all-closed', () => app.quit());
