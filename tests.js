// Hundreds of tests for each of the 14 questions, with a checker that knows every right answer (many questions accept more than one).
let seed = 7;
const rnd = (a, b) => { seed = (seed * 1103515245 + 12345) % 2147483648; return a + Math.floor((seed / 2147483648) * (b - a + 1)); };
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const word = (n, letters) => many(n, () => letters[rnd(0, letters.length - 1)]).join('');
const count = s => { const c = {}; for (const x of s) c[x] = (c[x] || 0) + 1; return c; };
const nums = (list, name = '') => list.join(' ');
const one = want => (c, t) => { const g = t(); return g === String(want(c)) ? null : { want: String(want(c)), got: g }; };
const yes = want => (c, t) => { const g = t(), w = want(c) ? 'YES' : 'NO'; return String(g).toUpperCase() === w ? null : { want: w, got: g }; };
const isInt = s => /^-?\d+$/.test(s ?? '');

function board([l, r]) { let S = 0, s = 0, c = 0; for (let v = l; v <= r; v++) S += v; if (S < 0) { [l, r] = [-r, -l]; S = -S; } for (let v = r; v >= l; v--) { s += v; c++; if (s >= S) break; } return c - 1; }
const rhythm = a => a.length - Math.max(...a.map(x => a.filter(y => y % x === 0).length));
const composite = x => { for (let d = 2; d * d <= x; d++) if (x % d === 0) return true; return false; };
function printer(s) { const st = [], done = new Set(); [...s].forEach((c, i) => { if (c === '1') st.push(i + 1); else if (c === '2' && st.length) done.add(st.pop()); else done.add(i + 1); }); return [...s].map((_, i) => i + 1).filter(i => !done.has(i)); }
const berries = (l, a) => { const s = new Set(); for (let x = 0; !s.has(x); x = (x + a) % l) s.add(x); return s; };
function juice([k, p, a]) { const s = [...a].sort((x, y) => x - y); let rest = s.reduce((x, y) => x + y, 0), best = rest; for (let g = 1; g * k <= s.length; g++) { for (let i = (g - 1) * k; i < g * k; i++) rest -= s[i]; best = Math.max(best, rest + g * p); } return best; }
function seen(p) { let k = 0, m = 0; const v = new Set(); p.forEach((x, i) => { if (x > m) { m = x; v.add(i); } }); m = 0; for (let i = p.length - 1; i >= 0; i--) if (p[i] > m) { m = p[i]; v.add(i); } return v.size; }

// batches(): lists of cases, small ones first. show(c): the case as input. check(c, next): reads the answer, null when it's right.
const T = {
  '2283A': { batches: () => { const all = []; for (let l = -8; l <= 8; l++) for (let r = l; r <= 8; r++) all.push([l, r]); return [all, many(4000, () => { const l = rnd(-100, 100); return [l, rnd(l, 100)]; })]; }, show: nums, check: one(board) },
  '2283B': { batches: () => [many(400, () => many(rnd(1, 6), () => rnd(1, 12))), many(20, () => many(rnd(1, 60), () => rnd(1, 1e9))), [many(5000, i => (i % 2 ? 1 : 2) * rnd(1, 5e8))]], show: a => `${a.length}\n${a.join(' ')}`, check: one(rhythm) },
  '2285A': { batches: () => [many(100, i => i + 1)], show: String, check: (n, t) => {
    const f = t(); if (n < 4) return f === '-1' ? null : { want: '-1', got: f }; if (f === '-1') return { want: `a permutation, one exists for n = ${n}`, got: '-1' };
    const p = [f, ...many(n - 1, () => t())], bad = p.findIndex((x, i) => !composite((i + 1) * x)); if (!p.every(isInt) || new Set(p.map(Number)).size !== n || p.some(x => x < 1 || x > n)) return { want: `the numbers 1 to ${n}, each once`, got: p.join(' ') };
    return bad < 0 ? null : { want: `every i times p_i composite, but ${bad + 1} times ${p[bad]} = ${(bad + 1) * p[bad]} isn't`, got: p.join(' ') };
  } },
  '2292A': { batches: () => { const all = []; for (let l = 2; l <= 22; l++) for (let a = 1; a <= 21; a++) for (let b = 1; b <= 21; b++) all.push([l, a, b]); return [all]; }, show: nums, check: one(([l, a, b]) => { const s = berries(l, b); return [...berries(l, a)].filter(x => s.has(x)).length; }) },
  '2292B': { batches: () => { const mk = (n, top) => { const k = rnd(1, n); return [k, rnd(1, top * 2), many(n, () => rnd(1, top))]; }; return [many(500, () => mk(rnd(1, 7), 9)), many(40, () => mk(rnd(1, 300), 5e8)), [[1, 1e9, many(200000, () => rnd(9e8, 1e9))]], [[1, 1, many(200000, () => rnd(1, 1e9))]]]; }, show: ([k, p, a]) => `${a.length} ${k} ${p}\n${a.join(' ')}`, check: one(juice) },
  '2275A': { batches: () => [many(3000, () => [rnd(-10, 10), rnd(-10, 10), rnd(1, 25)])], show: nums, check: ([x, y, r], t) => { const a = t(), b = t(); return isInt(a) && isInt(b) && (a - x) ** 2 + (b - y) ** 2 === r * r ? null : { want: `any point exactly ${r} away from ${x} ${y}`, got: `${a ?? ''} ${b ?? ''}`.trim() }; } },
  '2275B': { batches: () => [many(600, i => word(i < 30 ? rnd(1, 2) : rnd(1, 8), '123')), many(30, () => word(rnd(1, 400), '1123')), [word(200000, '1')], ['1'.repeat(100000) + '2'.repeat(100000)]], show: s => `${s.length}\n${s}`, check: (s, t) => { const w = printer(s), k = t(), g = many(isInt(k) ? Math.min(+k, s.length) : 0, () => t()); return k === String(w.length) && g.every((x, i) => x === String(w[i])) ? null : { want: `${w.length}\n${w.slice(0, 40).join(' ')}`, got: `${k ?? ''}\n${g.slice(0, 40).join(' ')}` }; } },
  '2278A': { batches: () => { const mix = s => [...s].map(c => [rnd(0, 1e6), c]).sort((a, b) => a[0] - b[0]).map(x => x[1]).join(''), good = () => { const e = word(rnd(1, 12), 'sixabcn'); return [mix(e + 'six'), mix(e)]; }; return [many(100, i => (i % 2 ? good() : [word(rnd(1, 6), 'six'), word(rnd(1, 4), 'six')])), many(100, i => { const [p, q] = good(); return i % 4 === 0 ? [p.replace(/./, 's'), q] : i % 4 === 1 ? [p, q + word(1, 'abcz')] : [p, q]; }), [['s'.repeat(100), 'x'.repeat(100)]]]; }, show: ([p, q]) => `${p.length} ${q.length}\n${p}\n${q}`, check: yes(([p, q]) => { const a = count(p), b = count(q); return [...'abcdefghijklmnopqrstuvwxyz'].every(c => (a[c] || 0) - (b[c] || 0) === ('six'.includes(c) ? 1 : 0)); }) },
  '2278B': { batches: () => { const all = []; for (let x = 0; x < 6; x++) for (let y = 0; y < 6; y++) for (let z = 0; z < 6; z++) if (x + y + z) all.push([x, y, z]); return [all, many(60, () => [rnd(1, 100), rnd(0, 100), rnd(0, 100)])]; }, show: nums, check: ([x, y, z], t) => {
    // the worst order of Alice's moves: a small assignment problem, solved exactly over how her Rocks and Scissors are spread
    const s = String(t() ?? ''), n = x + y + z; if (s.length !== n || /[^RSP]/.test(s)) return { want: `${n} letters, only R, S and P`, got: s };
    const c = count(s), R = c.R || 0, S = c.S || 0, P = c.P || 0; let worst = 1e9;
    for (let rr = 0; rr <= Math.min(R, x); rr++) for (let rs = 0; rs <= Math.min(S, x - rr); rs++) { const rp = x - rr - rs; if (rp > P) continue; for (let sr = Math.max(0, 0); sr <= Math.min(R - rr, y); sr++) { const lo = Math.max(0, y - sr - (P - rp)), hi = Math.min(S - rs, y - sr); if (lo > hi) continue; for (const ss of [lo, hi]) { const sp = y - sr - ss, pr = R - rr - sr, ps = S - rs - ss; worst = Math.min(worst, (rp + sr + ps) - (rs + sp + pr)); } } }
    return worst >= 0 ? null : { want: "moves with which Bob never loses, whatever Alice's order", got: `${s.slice(0, 60)}\n(some order beats this by ${-worst})` };
  } },
  '2266A': { batches: () => { const all = []; for (let n = 1; n <= 9; n++) for (let i = 0; i < 300; i++) all.push([n, rnd(0, n), rnd(0, n), rnd(0, n)]); return [all]; }, show: ([n, ...a]) => `${n}\n${a.join(' ')}`, check: one(([n, ...a]) => n - Math.min(...a)) },
  '2266B': { batches: () => [many(1000, () => [rnd(0, 6), rnd(0, 6), rnd(0, 6)]), many(1000, () => [rnd(0, 1e9), rnd(0, 1e9), rnd(0, 1e9)]), [[1e9, 0, 1e9], [0, 1e9, 1e9], [0, 1e9, 0]]], show: nums, check: one(([a, b, c]) => Math.max(Math.abs(a - b), Math.abs(a - b + c))) },
  '2290A': { batches: () => { const all = []; for (let a = 1; a <= 10; a++) for (let b = a; b <= 10; b++) for (let c = b; c <= 10; c++) all.push([a, b, c]); return [all]; }, show: nums, check: yes(([a, b, c]) => b === a + 1 && c === b + 1) },
  '2290B': { batches: () => [many(300, i => word(i < 20 ? rnd(1, 2) : rnd(1, 7), 'RB')), many(2000, () => word(rnd(1, 100), 'RB'))], show: s => `${s.length}\n${s}`, check: one(s => [...s].filter((c, i) => (i ? c === s[i - 1] : c === 'B')).length) },
  '2290C': { batches: () => [many(500, () => many(rnd(1, 7), () => rnd(1, 5))), many(30, () => many(rnd(1, 300), () => rnd(1, 200))), [many(200000, () => rnd(1, 1e9))], [many(200000, () => rnd(1, 3))]], show: a => `${a.length}\n${a.join(' ')}`, check: (a, t) => {
    const c = count(a), w = Object.values(c).reduce((s, x) => s + Math.min(x, 2), 0), k = t(), p = many(a.length, () => t());
    if (k !== String(w)) return { want: `${w} books visible`, got: `${k ?? ''}\n${p.slice(0, 40).join(' ')}` };
    const d = count(p); if (Object.keys(c).some(x => c[x] !== d[x])) return { want: 'the same books as in the input', got: `${k}\n${p.slice(0, 40).join(' ')}` };
    const s = seen(p.map(Number)); return s === w ? null : { want: `a row where ${w} books are visible, yours shows ${s}`, got: `${k}\n${p.slice(0, 40).join(' ')}` };
  } },
};

const reader = out => { const t = String(out).split(/\s+/).filter(Boolean); let i = 0; const next = () => t[i++]; next.left = () => t.length - i; return next; };
const input = (q, cases) => `${cases.length}\n${cases.map(q.show).join('\n')}\n`;

// run(input) → { out, slow, crashed, ms }. Resolves to { passed, ms } or { fail: { kind, input, want, got } }.
async function tryAll(id, run, onStep = () => { }) {
  const q = T[id]; seed = 7; let passed = 0, ms = 0;
  for (const cases of q.batches()) {
    const text = input(q, cases), r = await run(text); if (r.stopped) return { stopped: true };
    ms = Math.max(ms, r.ms);
    if (r.slow || (r.crashed && cases.length === 1)) return { passed, fail: { kind: r.slow ? 'slow' : 'crash', input: text, got: r.err || '' } };
    const next = reader(r.out);
    for (const [i, c] of cases.entries()) {
      const bad = q.check(c, next); if (!bad) continue;
      // Alone as well? If not, something is left over from the test before it.
      const single = input(q, [c]), s = await run(single); if (s.stopped) return { stopped: true };
      const t = reader(s.out), again = s.slow || s.crashed || q.check(c, t);
      if (again) return { passed: passed + i, fail: { kind: s.slow ? 'slow' : s.crashed ? 'crash' : 'wrong', input: single, want: bad.want, got: s.crashed ? s.err || 'It crashed.' : s.slow ? 'Nothing in time.' : (again.got ?? '') || 'Nothing' } };
      if (r.crashed) return { passed: passed + i, fail: { kind: 'crash', input: text, got: r.err || '' } };
      const from = Math.max(0, i - 1); return { passed: passed + i, fail: { kind: 'leftover', input: input(q, cases.slice(from, i + 1)), want: bad.want, got: bad.got || 'Nothing' } };
    }
    if (r.crashed) return { passed, fail: { kind: 'crash', input: text, got: r.err || '' } };
    if (next.left()) return { passed, fail: { kind: 'extra', input: text, want: 'nothing more', got: many(Math.min(10, next.left()), next).join(' ') } };
    passed += cases.length; onStep(passed);
  }
  return { passed, ms };
}
module.exports = { has: id => !!T[id], tryAll, ids: Object.keys(T) };
