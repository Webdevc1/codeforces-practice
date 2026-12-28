const test = require('node:test'), assert = require('node:assert');
const cf = require('../codeforces.js');
const id = t => cf.parse(t)?.id ?? null;

test('links and numbers', () => {
  assert.equal(id('4A'), '4A'); assert.equal(id(' 2283 b '), '2283B'); assert.equal(id('2283/B'), '2283B'); assert.equal(id('2284A2'), '2284A2');
  assert.equal(id('https://codeforces.com/contest/2283/problem/B'), '2283B');
  assert.equal(id('codeforces.com/problemset/problem/2302/D1?locale=en'), '2302D1');
  assert.equal(id('https://codeforces.com/contest/2283'), null); assert.equal(id('hello'), null); assert.equal(id(''), null); assert.equal(id('https://codeforces.com/gym/100092/problem/A'), null);
});
test('languages', () => {
  const o = ['GNU G++17 7.3.2', 'GNU G++20 13.2 (64 bit, winlibs)', 'GNU G++23 14.2 (64 bit, msys2)', 'Java 21 64bit', 'JavaScript V8 4.8.0', 'Python 2.7.18', 'Python 3.13.2', 'PyPy 3.10 (7.3.15, 64bit)'].map((text, i) => ({ text, value: String(i) }));
  assert.equal(cf.pickLang('cpp', o).value, '2'); assert.equal(cf.pickLang('java', o).value, '3'); assert.equal(cf.pickLang('python', o).value, '7');
  assert.equal(cf.pickLang('cpp', o.slice(0, 1)).value, '0'); assert.equal(cf.pickLang('java', o.slice(4, 5)), null);
});
test('verdicts', () => {
  assert.equal(cf.verdict({}).done, false); assert.equal(cf.verdict({ verdict: 'TESTING', passedTestCount: 3 }).text, 'Running, 3 tests passed');
  assert.equal(cf.verdict({ verdict: 'OK' }).ok, true); assert.equal(cf.verdict({ verdict: 'WRONG_ANSWER', passedTestCount: 1 }).text, 'Wrong answer on test 2');
  assert.equal(cf.verdict({ verdict: 'COMPILATION_ERROR', passedTestCount: 0 }).text, "Didn't compile"); assert.equal(cf.verdict({ verdict: 'INPUT_PREPARATION_CRASHED' }).text, 'Input preparation crashed on test 1');
});
test('questions file', () => {
  const q = require('../problems.json');
  assert.equal(q.length, 14); assert.equal(new Set(q.map(x => x.id)).size, 14);
  for (const x of q) { assert.equal(cf.parse(x.id).id, x.id); assert.equal(x.hints.length, 3); }
});
