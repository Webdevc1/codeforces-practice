// The Python side: every Python answer passes, mistakes are caught, and errors point at the right line.
const { test } = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const T = require('../tests.js'), run = require('../run.js'), A = require('../answers.json');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfp-')), skip = !run.find('python') && 'no Python here';
const go = async (id, code) => { const b = await run.build('python', code, dir); assert.ok(b.ok, `${id}: ${b.text}`); return T.tryAll(id, x => b.run(x, 10000)); };
for (const id of T.ids) test(`${id} in Python`, { skip }, async () => { const r = await go(id, A[id].python); assert.equal(r.fail, undefined, JSON.stringify(r.fail)?.slice(0, 300)); assert.ok(run.harmless('python', A[id].python)); });
test('a typing mistake is reported on its own line', { skip }, async () => {
  const code = fs.readFileSync(path.join(__dirname, 'broken.py.txt'), 'utf8'), b = await run.build('python', code, dir); assert.equal(b.ok, false); assert.equal(b.line, 10); assert.match(b.text, /SyntaxError/);
  const c = await run.build('python', code.replace('j=c-1, summer=0', 'j=c-1; summer=0'), dir); assert.equal(c.line, 19); assert.match(c.text, /IndentationError/);
});
test('a crash names the line and the reason', { skip }, async () => {
  const code = fs.readFileSync(path.join(__dirname, 'broken.py.txt'), 'utf8').replace('j=c-1, summer=0', 'j=c-1; summer=0').replace('     if done:', '    if done:'), b = await run.build('python', code, dir); assert.ok(b.ok, b.text);
  const o = await b.run('1\n0 0\n', 5000); assert.ok(o.crashed); assert.equal(run.crash('python', o).line, 14); assert.match(run.crash('python', o).text, /NameError: name 'false' is not defined.*\(line 14\)/);
  const d = await go('2283A', code.replace('false', 'False').replace('true', 'True')); assert.ok(d.fail);      // the idea is wrong as well
  const deep = await run.build('python', 'def f(x):\n    return f(x + 1)\nf(0)\n', dir), k = run.crash('python', await deep.run('', 8000)); assert.equal(k.line, 2); assert.match(k.text, /RecursionError/);
});
test('mistakes in Python are caught', { skip }, async () => {
  assert.equal((await go('2283A', A['2283A'].python.replace('taken - 1', 'taken'))).fail.kind, 'wrong');
  assert.equal((await go('2290B', A['2290B'].python.replace('elif', 'elif').replace('switches += 1', 'switches += 2'))).fail.kind, 'wrong');
  assert.equal((await go('2275B', A['2275B'].python.replace(' and memory', ''))).fail.kind, 'crash');
});
