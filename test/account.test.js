const test = require('node:test'), assert = require('node:assert');
const a = require('../account.js');
const s = (c, i, verdict, at, name = 'n' + c + i) => ({ creationTimeSeconds: at, verdict, problem: { contestId: c, index: i, name } });

test('usernames', () => {
  assert.equal(a.handleOf(' captain '), 'captain'); assert.equal(a.handleOf('https://codeforces.com/profile/Sea.Dog_1?x=1'), 'Sea.Dog_1'); assert.equal(a.handleOf('@me-2'), 'me-2');
  assert.equal(a.handleOf(''), null); assert.equal(a.handleOf('two words'), null); assert.equal(a.handleOf('https://codeforces.com/contest/4'), null);
});
test('your tries', () => {
  const m = a.marks([s(4, 'A', 'WRONG_ANSWER', 9), s(5, 'B', 'TIME_LIMIT_EXCEEDED', 8), s(4, 'A', 'OK', 7), s(5, 'B', 'WRONG_ANSWER', 6), s(100001, 'A', 'OK', 5), s(6, 'C', undefined, 4)]);
  assert.deepEqual(Object.keys(m), ['4A', '5B']); assert.equal(m['4A'].ok, true); assert.equal(m['5B'].ok, false); assert.equal(m['5B'].tries, 2); assert.equal(m['5B'].last, 'Too slow');
});
test('list, twins and level', () => {
  const p = (contestId, index, name, rating, tags = ['dp']) => ({ contestId, index, name, rating, tags });
  const list = a.slim({ problems: [p(1501, 'A', 'Same', 900), p(1500, 'C', 'Same', 900), p(1502, 'B', 'Hard', 1600), p(1503, '01', 'Joke', 800), p(1504, 'A', 'Fun', 800, ['*special']), p(1505, 'A', 'Easy', 800)], problemStatistics: [{ solvedCount: 5 }, {}, {}, {}, {}, { solvedCount: 9 }] });
  assert.equal(list.length, 5);
  const m = a.twins(list, a.marks([s(1500, 'C', 'OK', 1, 'Same')]));
  assert.equal(m['1501A'].ok, true); assert.equal(m['1502B'], undefined);
  assert.deepEqual(a.suggest(list, m, 790).map(x => x.id), ['1505A']); assert.deepEqual(a.suggest(list, {}, 1530).map(x => x.id), ['1502B']);
  assert.deepEqual(a.level(null), [800, 1000]); assert.deepEqual(a.level(1349), [1300, 1500]); assert.deepEqual(a.level(4000), [3300, 3500]);
});
