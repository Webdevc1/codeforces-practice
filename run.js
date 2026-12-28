// Compiles and runs a solution on this computer, in a folder of its own.
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WIN = process.platform === 'win32', EXE = WIN ? '.exe' : '';
const NAMES = { cpp: ['g++'], python: WIN ? ['python'] : ['python3'], java: ['java'] };
const PLACES = { cpp: ['C:\\msys64\\ucrt64\\bin', 'C:\\msys64\\mingw64\\bin', 'C:\\MinGW\\bin', 'C:\\mingw64\\bin', 'C:\\TDM-GCC-64\\bin', 'C:\\w64devkit\\bin', 'C:\\Program Files\\CodeBlocks\\MinGW\\bin'], python: ['C:\\Program Files\\Python313', 'C:\\Python314'], java: [] };

function find(lang) {
  if (process.env.CF_PRACTICE_NO_COMPILER) return null;      // for the tests
  // WindowsApps holds a fake "python" that only opens the Store
  const dirs = [...(WIN ? PLACES[lang] : []), ...String(process.env.PATH || process.env.Path || '').split(path.delimiter).filter(d => d && !/WindowsApps/i.test(d))];
  for (const d of dirs) for (const n of NAMES[lang] || []) { const f = path.join(d, n + EXE); try { if (fs.statSync(f).isFile()) return f; } catch { } }
  return null;
}

const ends = s => (s.length > 5000 ? s.slice(0, 1500) + '\n...\n' + s.slice(-3000) : s);      // Python says what went wrong at the very end
// A crash in one readable line, with the line of your code if it's known
function crash(lang, o) {
  const last = o.err.trim().split('\n').at(-1)?.trim() || '';
  if (lang === 'python') { const at = [...o.err.matchAll(/File "[^"]*main\.py", line (\d+)/g)].at(-1); return { line: at ? +at[1] : null, text: `${last || 'Python stopped with an error.'}${at ? ` (line ${at[1]})` : ''}` }; }
  if (lang === 'java') { const at = o.err.match(/Main\.java:(\d+)/); return { line: at ? +at[1] : null, text: (o.err.match(/^(?:Exception.*|.*error:.*)$/m) || [last])[0].slice(0, 300) }; }
  const code = o.code >>> 0;
  if (/Assertion/.test(o.err)) return { line: null, text: /__n < this->size\(\)/.test(o.err) ? 'It used an index outside a vector or string.' : /empty\(\)/.test(o.err) ? 'It took something out of an empty container.' : last.slice(0, 300) };
  return { line: null, text: code === 0xc00000fd ? 'The recursion went too deep.' : code === 0xc0000005 || o.code === null ? 'It used memory that isn\'t its own, usually an index outside an array, or recursion that never ends.' : code === 0xc0000094 ? 'It divided by zero.' : last.slice(0, 300) || `It stopped with code ${o.code}.` };
}

function exec(file, args, { cwd, input = '', limit = 5000, signal, tool } = {}) {
  return new Promise(ok => {
    const env = { ...process.env }, key = Object.keys(env).find(k => /^path$/i.test(k)) || 'PATH'; if (tool) env[key] = path.dirname(tool) + path.delimiter + (env[key] || '');
    const t0 = performance.now(), out = [], err = []; let size = 0, slow = false, done = false, p;
    const end = x => { if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', stop); ok({ out: Buffer.concat(out).toString('utf8'), err: ends(Buffer.concat(err).toString('utf8')), ms: performance.now() - t0, slow, stopped: !!signal?.aborted, ...x }); };
    const stop = () => { try { p.kill('SIGKILL'); } catch { } };
    const timer = setTimeout(() => { slow = true; stop(); }, limit);
    try { p = spawn(file, args, { cwd, env, windowsHide: true }); } catch (e) { return end({ failed: e.message }); }
    if (signal?.aborted) stop(); signal?.addEventListener('abort', stop);
    p.stdin.on('error', () => { }); p.stdin.end(input);
    p.stdout.on('data', d => { size += d.length; if (size > 30e6) { slow = true; stop(); } else out.push(d); });
    p.stderr.on('data', d => { if (err.length < 200) err.push(d); });
    p.on('error', e => end({ failed: e.message })); p.on('close', (code, sig) => end({ crashed: !slow && !signal?.aborted && (code !== 0 || !!sig), code }));
  });
}

let no = 0;
// → { ok, warn, run(input, limit) } or { ok: false, text, line } or { none: true } when nothing here can run this language
async function build(lang, code, folder, signal) {
  const tool = find(lang); if (!tool) return { none: true };
  if (!no) fs.rmSync(folder, { recursive: true, force: true });
  const dir = path.join(folder, `${process.pid}-${++no}`); fs.mkdirSync(dir, { recursive: true });
  const src = path.join(dir, { cpp: 'main.cpp', python: 'main.py', java: 'Main.java' }[lang]); fs.writeFileSync(src, code);
  let file = tool, args = [src], warn = '';
  if (lang === 'cpp') {
    file = path.join(dir, 'main' + (EXE || '.out')); args = [];
    // like Codeforces: -O2 and a 256 MB stack. The assertions turn "reads past the end of a vector" from luck into a clear crash.
    const r = await exec(tool, ['-std=c++20', '-O2', '-Wall', '-Wextra', '-D_GLIBCXX_ASSERTIONS', ...(WIN ? ['-static', '-Wl,--stack,268435456'] : []), '-o', file, src], { cwd: dir, limit: 60000, signal, tool });
    if (r.stopped) return { stopped: true }; if (r.failed || r.slow) return { none: true };
    const tidy = r.err.split(src).join('main.cpp').split(src.replace(/\\/g, '/')).join('main.cpp');
    if (r.crashed) { const m = tidy.match(/main\.cpp:(\d+):\d+: (?:fatal )?error: (.*)/); return { ok: false, line: m ? +m[1] : null, text: m ? m[2].replace(/[‘’]/g, "'") : tidy.slice(0, 600) }; }
    warn = tidy.split('\n').filter(l => /warning:/.test(l)).slice(0, 8).join('\n');
  }
  if (lang === 'python') { const r = await exec(tool, ['-c', 'import sys;compile(open(sys.argv[1],encoding="utf8").read(),"main.py","exec")', src], { cwd: dir, limit: 15000, signal }); if (r.failed) return { none: true }; if (r.crashed) { const m = [...r.err.matchAll(/File "main\.py", line (\d+)/g)].at(-1); return { ok: false, line: m ? +m[1] : null, text: r.err.trim().split('\n').at(-1) }; } }
  return { ok: true, warn, run: (input, limit) => exec(file, args, { cwd: dir, input, limit, signal, tool }) };
}

// Code that an AI wrote only runs here when it does nothing but read, calculate and print.
const HEADERS = /^(bits\/stdc\+\+\.h|iostream|iomanip|sstream|vector|string|algorithm|map|set|unordered_map|unordered_set|queue|stack|deque|list|array|bitset|tuple|utility|numeric|functional|cmath|cstdio|cstdlib|cstring|climits|cstdint|limits|random|chrono|cassert|numbers|ranges|bit|complex|iterator|memory|string_view|optional|variant|compare|ext\/pb_ds\/(assoc_container|tree_policy)\.hpp)$/;
function harmless(lang, code) {
  const plain = code.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, '');
  if (lang === 'cpp') return !/\\\r?\n|\?\?|##|%:/.test(plain) && [...plain.matchAll(/^\s*#\s*(\w+)\s*(.*)$/gm)].every(([, d, rest]) => (d === 'include' ? HEADERS.test((rest.match(/^<([^>]+)>\s*$/) || [])[1] || '') : d === 'define' || d === 'undef' || (d === 'pragma' && /^GCC (optimize|target)/.test(rest))))
    && !/\b(system|w?popen|_w?popen|f(re)?open(_s)?|_wfopen|[iow]?fstream|w?[io]fstream|filebuf|FILE|tmpfile|unlink|_unlink|rename|exec[lv]\w*|_exec\w*|_?w?spawn\w*|posix_\w+|fork|CreateProcess\w*|ShellExecute\w*|WinExec|LoadLibrary\w*|dlopen|filesystem|getenv|_?putenv|setenv|syscall|asm|__asm\w*|_asm|extern|thread|import|module)\b/.test(plain) && !/\bremove\s*\([^,()]*(\(\))?\s*\)/.test(plain);
  if (lang === 'python') { const p = plain.replace(/#.*$/gm, ''); return [...p.matchAll(/^\s*(?:from\s+([\w.]+)\s+import|import\s+(.+))/gm)].every(([, a, b]) => (a ? [a] : b.split(',').map(x => x.trim().split(/\s+as\s+/)[0])).every(m => /^(sys|math|collections|heapq|bisect|itertools|functools|random|string|re|array|operator)$/.test(m))) && !/\b(open|exec|eval|compile|getattr|setattr|globals|locals|vars|breakpoint|modules)\b/.test(p) && !/__(?!name__|main__)\w+/.test(p); }
  return false;
}
const same = (a, b) => { const n = s => String(s).trim().split(/\s+/).join(' ').toLowerCase(); return n(a) === n(b); };
module.exports = { find, build, crash, harmless, same };
