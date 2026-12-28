// What the app knows about Codeforces: links, its pages and its verdicts. No Electron in here, so it can be tested alone.

// "4A", "2283 b", or any link to a problem → { id, contest, index }
function parse(text) {
  const t = String(text || '').trim();
  const m = t.match(/codeforces\.com\/(?:contest\/(\d+)\/problem|problemset\/(?:problem|submit)\/(\d+))\/([a-z]\d{0,2})(?![\w])/i)
    || t.match(/^(\d{1,5})()\s*[\/-]?\s*([a-z]\d{0,2})$/i);
  if (!m) return null;
  const contest = +(m[1] || m[2]), index = m[3].toUpperCase();
  return contest ? { id: contest + index, contest, index } : null;
}

// The languages in our menu, and which entry of Codeforces's own menu each one means, best first.
const LANGS = {
  cpp: [/(G|C)\+\+23.*64/i, /(G|C)\+\+2[03]/i, /(G|C)\+\+17/i, /G\+\+/i],
  python: [/PyPy ?3.*64/i, /PyPy ?3/i, /^Python 3/i],
  java: [/^Java 2\d/i, /^Java \d/i],
};
function pickLang(lang, options) {
  for (const re of LANGS[lang] || []) { const o = options.find(x => re.test(x.text.trim())); if (o) return o; }
  return null;
}

// ---------- these run inside the Codeforces page ----------
const inPage = (fn, ...args) => `(${fn})(${args.map(a => JSON.stringify(a)).join(',')})`;

function readQuestion() {
  const s = document.querySelector('.problem-statement');
  if (!s) return { found: false, title: document.title, robotCheck: !!document.querySelector('#challenge-form, #challenge-running, .cf-turnstile, iframe[src*="challenges.cloudflare.com"]') || /just a moment/i.test(document.title) };
  const last = q => s.querySelector(q)?.lastChild?.textContent.trim() || '';
  const tags = [...document.querySelectorAll('.tag-box')].map(e => e.textContent.trim());
  const rating = tags.find(t => /^\*\d+$/.test(t));
  return {
    found: true,
    name: (s.querySelector('.title')?.textContent || '').replace(/^\s*\w+\.\s*/, '').trim(),
    time: last('.time-limit'), memory: last('.memory-limit').replace(/ ?megabytes?/, ' MB'),
    rating: rating ? +rating.slice(1) : null,
    topics: tags.filter(t => !t.startsWith('*')),
    tutorial: [...document.querySelectorAll('#sidebar a[href*="/blog/entry/"]')].find(a => /tutorial|разбор/i.test(a.textContent))?.href || null,
    round: (document.querySelector('#sidebar .rtable a')?.textContent || '').replace(/ \(Rated for[^)]*\)/, '').trim(),
  };
}

// The question as text for Claude, with the formulas as TeX, and the samples to run.
function readTask() {
  const s = document.querySelector('.problem-statement'); if (!s) return null;
  const phase = (document.querySelector('.contest-state-phase')?.textContent || '').trim();
  const text = e => {
    const k = e.cloneNode(true);
    k.querySelectorAll('.MathJax_Preview, .MathJax, .MathJax_Display, .MathJax_SVG, .MathJax_CHTML, style, .input-output-copier').forEach(x => x.remove());
    k.querySelectorAll('script').forEach(x => x.replaceWith(/math\/tex/.test(x.type) ? ` $${x.textContent}$ ` : ''));
    k.querySelectorAll('img').forEach(x => x.replaceWith(' [a picture] '));
    k.querySelectorAll('br').forEach(x => x.replaceWith('\n')); k.querySelectorAll('p, li, div').forEach(x => x.append('\n'));
    return k.textContent.replace(/\${3}/g, '$').replace(/[ \t]+/g, ' ').replace(/ *\n\s*/g, '\n').trim();
  };
  const pre = e => { const k = e.cloneNode(true), lines = [...k.querySelectorAll('.test-example-line')]; k.querySelectorAll('br').forEach(x => x.replaceWith('\n')); return (lines.length ? lines.map(x => x.textContent.replace(/\n$/, '')).join('\n') : k.textContent).replace(/^\n/, '').trimEnd() + '\n'; };
  const ins = [...s.querySelectorAll('.sample-test .input pre')].map(pre), outs = [...s.querySelectorAll('.sample-test .output pre')].map(pre);
  return {
    live: !!phase && !/finished|final|practice|закончено|финальн|дорешив/i.test(phase),      // Codeforces forbids AI while a contest runs
    text: [...s.children].filter(e => !e.matches('.sample-tests')).map(text).join('\n\n').slice(0, 60000),
    samples: ins.map((input, i) => ({ input, output: outs[i] || '' })),
    interactive: /this is an interactive problem/i.test(s.textContent),
  };
}

function readSubmitPage() {
  const lang = document.querySelector('select[name=programTypeId]');
  const errors = [...document.querySelectorAll('span.error')].filter(e => e.offsetParent).map(e => e.textContent.trim()).filter(Boolean);
  return {
    form: !!(lang && document.getElementById('sourceCodeTextarea')),
    langs: lang ? [...lang.options].map(o => ({ value: o.value, text: o.textContent })) : [],
    signedOut: !!document.querySelector('.lang-chooser a[href^="/enter"]') || location.pathname === '/enter',
    handle: (document.querySelector('.lang-chooser a[href^="/profile/"]')?.getAttribute('href') || '').split('/')[2] || null,
    robotCheck: !!document.querySelector('.cf-turnstile, .g-recaptcha, iframe[src*="challenges.cloudflare.com"], #challenge-form') || /just a moment/i.test(document.title),
    errors,
  };
}

// Puts the code in the form. Presses the page's own Submit button only when it doesn't ask for a human first.
function fillForm(code, langValue, press) {
  document.querySelector('select[name=programTypeId]').value = langValue;
  const box = document.getElementById('sourceCodeTextarea');
  try { if (window.ace && document.getElementById('editor')) window.ace.edit('editor').setValue(code, -1); } catch { }
  box.value = code;
  const button = document.querySelector('form input.submit, form button.submit, .submit');
  if (!press || !button) return false;
  button.disabled = false;
  button.click();
  return true;
}

// ---------- verdicts ----------
const WORDS = {
  WRONG_ANSWER: 'Wrong answer', TIME_LIMIT_EXCEEDED: 'Too slow', MEMORY_LIMIT_EXCEEDED: 'Too much memory',
  RUNTIME_ERROR: 'Crashed', COMPILATION_ERROR: "Didn't compile", PRESENTATION_ERROR: 'Wrong output format',
  IDLENESS_LIMIT_EXCEEDED: 'Waited for input that never came', CHALLENGED: 'Hacked', SKIPPED: 'Skipped by Codeforces', REJECTED: 'Rejected',
};
// One submission from Codeforces's public API → what to show
function verdict(sub) {
  const n = (sub.passedTestCount || 0) + 1;
  if (!sub.verdict || sub.verdict === 'TESTING') return { done: false, text: sub.passedTestCount ? `Running, ${sub.passedTestCount} tests passed` : 'Waiting for the judge' };
  if (sub.verdict === 'OK') return { done: true, ok: true, text: 'Accepted' };
  const word = WORDS[sub.verdict] || sub.verdict.toLowerCase().replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
  const noTest = ['COMPILATION_ERROR', 'SKIPPED', 'CHALLENGED', 'REJECTED'].includes(sub.verdict);
  return { done: true, ok: false, text: noTest ? word : `${word} on test ${n}` };
}

module.exports = { parse, pickLang, inPage, readQuestion, readTask, readSubmitPage, fillForm, verdict, WORDS };
