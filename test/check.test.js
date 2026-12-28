// Every bundled answer must pass its tester, and typical mistakes must be caught. Needs g++.
const { test } = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const T = require('../tests.js'), run = require('../run.js'), A = require('../answers.json');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-')), skip = !run.find('cpp') && 'no g++ here';
const go = async (id, code) => { const b = await run.build('cpp', code, dir); assert.ok(b.ok, `${id}: ${b.text}`); return T.tryAll(id, x => b.run(x, 4000)); };
const wrong = {      // [what to change, into what, kind of failure]
  '2283A': [['taken - 1', 'taken'], ['if (S < 0)', 'if (S < -1000000)']], '2283B': [['x % smallest', 'smallest % x']], '2285A': [['n < 4', 'n < 3', 'crash'], ['swap(p[1], p[4])', 'swap(p[1], p[n])']], '2292A': [['walk(l, b)', 'walk(l, a)']],
  '2292B': [['0LL', '0'], ['joy -= a[i]', 'joy -= a[n - 1 - i]'], ['joy = accumulate(a.begin(), a.end(), 0LL);', 'joy = 0; for (int i = 0; i < n; i++) for (int j = 0; j < n; j++) joy += (i == j) * a[(i * 7LL + joy) % 1 + i];', 'slow']],
  '2275A': [['x + r', 'x + r + 1']], '2275B': [['command == \'2\' && !memory.empty()', 'command == \'2\' && (printed[i] = true) && !memory.empty()'], [' && !memory.empty()', '', 'crash']], '2278A': [['left[i] != want', 'left[i] < want'], ['left[c - \'a\']--', 'left[c - \'a\'] = max(0, left[c - \'a\'] - 1)']],
  '2278B': [['if (y >= z)', 'if (y <= z)'], ['x + y + z, move', 'x + y, move']], '2266A': [['min({a, b, c})', 'min(a, b)']], '2266B': [['max(llabs(d), llabs(d + c))', 'llabs(d + c)']], '2290A': [['c == b + 1', 'c >= b + 1']], '2290B': [["char pen = 'R'", "static char pen = 'R'", 'leftover'], ["pen = 'R';\n        int", "pen = 'B';\n        int"]],
  '2290C': [['cnt >= 2', 'cnt >= 3'], ['visible += min(cnt, 2)', 'visible += min(cnt, 1)'], ['reverse(right.begin(), right.end());', '']],
};
test('all 14 have a tester and an answer', () => { const ids = require('../problems.json').map(p => p.id).sort(); assert.deepEqual(Object.keys(A).sort(), ids); assert.deepEqual([...T.ids].sort(), ids); });
for (const id of T.ids) test(id, { skip }, async () => {
  const r = await go(id, A[id].code); assert.equal(r.fail, undefined, JSON.stringify(r.fail)?.slice(0, 400)); assert.ok(r.passed >= 100);
  assert.ok(run.harmless('cpp', A[id].code));
  for (const [a, b, kind] of wrong[id]) { assert.ok(A[id].code.includes(a), `${id}: ${a}`); const w = await go(id, A[id].code.replace(a, b)); assert.ok(w.fail, `${id}: not caught: ${b}`); if (kind) assert.equal(w.fail.kind, kind, `${id} ${b}`); assert.ok(w.fail.kind !== 'wrong' || w.fail.input.length < 400, w.fail.input.length); }
});
test('compile errors name the line', { skip }, async () => { const b = await run.build('cpp', '#include <iostream>\nint main() {\n  int x = 1\n  return x;\n}', dir); assert.equal(b.ok, false); assert.ok(b.line >= 3); assert.match(b.text, /expected/); });
test('only harmless programs by Claude are run', () => {
  const ok = c => run.harmless('cpp', c), H = '#include <bits/stdc++.h>\nusing namespace std;\n';
  assert.ok(ok(H + '#define ll long long\nint main(){vector<int>v;v.erase(remove(v.begin(),v.end(),1),v.end());auto s=v;}'));
  for (const bad of ['int main(){system("x");}', 'int main(){ofstream f("a");}', 'int main(){remove("a");}', 'int main(){string s;remove(s.c_str());}', '#include <windows.h>\nint main(){}', '#include "/etc/passwd"\nint main(){}', '#define A sys##tem\nint main(){}', 'int main(){asm("nop");}', 'extern "C" int f();int main(){}', 'int main(){sys\\\ntem("x");}']) assert.ok(!ok(H + bad), bad);
  const py = c => run.harmless('python', c); assert.ok(py('import sys, math\nfrom collections import Counter\nif __name__ == "__main__":\n  print(1)')); for (const bad of ['import os', 'import sys, subprocess', 'open("x")', 'eval("1")', '().__class__', 'from os import path']) assert.ok(!py(bad), bad);
});
