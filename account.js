// What the public Codeforces lists mean: your tries, the question list, and what to do next. No Electron, no internet.
const { WORDS } = require('./codeforces.js');

// "captain", "codeforces.com/profile/captain" → captain
function handleOf(text) {
  const t = String(text || '').trim();
  const m = t.match(/codeforces\.com\/profile\/([^/?#\s]+)/i);
  const h = m ? decodeURIComponent(m[1]) : t.replace(/^@/, '');
  return /^[\w.-]{2,24}$/.test(h) ? h : null;
}

// Every submission of an account → per question: solved or not, how many tries, how the last one ended
function marks(subs) {
  const out = {};
  for (const s of subs) {            // newest first
    const c = s.problem.contestId;
    if (!c || c >= 100000 || !s.verdict || s.verdict === 'TESTING') continue;      // gym rounds aren't in the question list
    const id = c + s.problem.index, m = out[id] ||= { ok: false, tries: 0, at: s.creationTimeSeconds, last: s.verdict === 'OK' ? '' : (WORDS[s.verdict] || 'Not accepted'), name: s.problem.name };
    m.tries++;
    if (s.verdict === 'OK') m.ok = true;
  }
  return out;
}

// The full list, only what we show. Questions numbered 01, 02... are from a few joke rounds and are left out.
function slim(r) {
  return r.problems.flatMap((p, i) => /^[A-Z]\d{0,2}$/.test(p.index) ? [{
    id: p.contestId + p.index, contest: p.contestId, name: p.name, rating: p.rating || null, topics: p.tags, solvers: r.problemStatistics[i]?.solvedCount || 0,
  }] : []);
}

// The same question often sits in a Div. 1 and a Div. 2 round, under two numbers. Solving one solves both.
function twins(list, mine) {
  const ok = new Map();
  for (const [id, m] of Object.entries(mine)) if (m.ok) ok.set(m.name, [...(ok.get(m.name) || []), parseInt(id)]);
  const out = {};
  for (const p of list) if (!mine[p.id]?.ok && ok.get(p.name)?.some(c => Math.abs(c - p.contest) === 1)) out[p.id] = { ...(mine[p.id] || { tries: 0, at: 0, last: '', name: p.name }), ok: true };
  return { ...mine, ...out };
}

// Your level and a little above, newer rounds, the ones most people managed first.
function level(rating) { const lo = Math.min(3300, Math.max(800, Math.round((rating || 800) / 100) * 100)); return [lo, lo + 200]; }
function suggest(list, mine, rating, each = 12) {
  const [lo, hi] = level(rating), out = [];
  for (let r = lo; r <= hi; r += 100) {
    out.push(...list.filter(p => p.rating === r && p.contest >= 1400 && !p.topics.includes('*special') && !mine[p.id]?.ok).sort((a, b) => b.solvers - a.solvers).slice(0, each));
  }
  return out;
}

module.exports = { handleOf, marks, slim, twins, level, suggest };
