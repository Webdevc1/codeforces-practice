// Makes the code box feel like VS Code: Tab, Backspace, Enter, } and paste all keep to steps of four spaces.
const STEP = 4, Pass = window.CodeMirror.Pass;
const lead = s => s.match(/^[ \t]*/)[0];
const width = s => { let n = 0; for (const c of lead(s)) n += c === '\t' ? STEP - (n % STEP) : 1; return n; };
const blank = s => !s.trim();
const spaces = n => ' '.repeat(Math.max(0, n));
const bare = s => s.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""').replace(/\/\/.*$/, '').trimEnd();      // without strings and comments
const OPENS = /^\s*(?:\}\s*)?(?:if|for|while|else|do)\b(?!.*;\s*$)/;

function tab(cm) {
  if (cm.somethingSelected()) return cm.indentSelection('add');
  cm.operation(() => {
    const { line, ch } = cm.getCursor(), text = cm.getLine(line);
    if (blank(text.slice(0, ch))) {      // in front of the code: the whole line moves to the next step
      const now = width(text), next = now - (now % STEP) + STEP;
      cm.replaceRange(spaces(next), { line, ch: 0 }, { line, ch: lead(text).length }, '+input'); cm.setCursor({ line, ch: next });
    } else cm.replaceSelection(spaces(STEP - (ch % STEP)), 'end', '+input');
  });
}
function backspace(cm) {
  if (cm.somethingSelected()) return Pass;
  const { line, ch } = cm.getCursor(), before = cm.getLine(line).slice(0, ch);
  if (!ch || !blank(before)) return Pass;
  const now = width(before), to = now - (now % STEP || STEP);
  cm.replaceRange(spaces(to), { line, ch: 0 }, { line, ch }, '+delete');
}
// CodeMirror pushes the next line to the right after any line without a semicolon. Only do that where the line really goes on.
function enter(cm, lang) {
  cm.execCommand('newlineAndIndent');
  const { line } = cm.getCursor(), last = bare(cm.getLine(line - 1)); if (cm.listSelections().length > 1) return;
  if (lang === 'python') { if (/^\s*(?:return\b.*|break|continue|pass|raise\b.*)$/.test(last) && !/[([{,\\]$/.test(last)) indent(cm, line, width(last) - STEP); return; }
  const c = cm.getStateAfter(line - 1, true)?.context;
  if (c?.type === 'statement' && last && !OPENS.test(last) && !/^(?:if|for|while|else|do)$/.test(c.info) && !/(?:[-+*/%&|<>=?,^!~:]|\breturn)$/.test(last)) indent(cm, line, c.indented);
}
function indent(cm, line, n) { const old = lead(cm.getLine(line)).length; cm.replaceRange(spaces(n), { line, ch: 0 }, { line, ch: old }, '+input'); }
// Typing } on an empty line when the } that was added for you is waiting right below: use that one.
function brace(cm) {
  if (cm.somethingSelected()) return Pass;
  const { line } = cm.getCursor(); if (!blank(cm.getLine(line)) || !line) return Pass;
  let to = line + 1; while (to < cm.lineCount() && blank(cm.getLine(to))) to++;
  if (to >= cm.lineCount() || !cm.getLine(to).trim().startsWith('}')) return Pass;
  const all = cm.getValue().split('\n').map(bare).join('\n'); if (all.split('{').length !== all.split('}').length) return Pass;
  const ch = lead(cm.getLine(to)).length; cm.operation(() => { cm.replaceRange('', { line: line - 1, ch: cm.getLine(line - 1).length }, { line: to - 1, ch: cm.getLine(to - 1).length }, '+delete'); cm.setCursor({ line, ch: ch + 1 }); });
}

// Inside quotes and comments a bracket is just a letter, so nothing gets added behind it.
function inText(cm) {
  const at = cm.getCursor(), t = cm.getTokenAt(at); if (/comment/.test(t.type || '')) return true;
  return /string/.test(t.type || '') && (t.end > at.ch || t.string.length < 2 || !/(?:^|[^\\])["']$/.test(t.string));
}
const letter = c => cm => (cm.somethingSelected() || !inText(cm) ? Pass : cm.replaceSelection(c, 'end', '+input'));

// A pasted block keeps its own shape and moves as a whole to where the cursor is.
function shape(lines, target, atStart) {
  lines = lines.map(l => (blank(l) ? '' : spaces(width(l)) + l.slice(lead(l).length)));
  const rest = lines.slice(1).filter(l => l), first = width(lines[0]); let base = first;
  if (!first && rest.length) {      // copied from the middle of its first line: work out how far in that line was
    const least = Math.min(...rest.map(width)), head = bare(lines[0]);
    if (/^\s*[}\])]/.test(rest.at(-1)) && width(rest.at(-1)) === least) base = least;
    else base = /[{([:]$/.test(head) || OPENS.test(head) ? least - STEP : least;
    base = Math.max(0, base);
  }
  return lines.map((l, i) => (!l ? '' : i ? spaces(width(l) - base + target) + l.trimStart() : atStart ? l.trimStart() : l));
}
function paste(cm, change) {
  if (change.origin !== 'paste') return;
  const { from } = change, text = change.text.map(l => l.replace(/\r/g, '').replace(/\u00a0/g, ' ')), before = cm.getLine(from.line).slice(0, from.ch), start = blank(before);
  if (text.length < 2) { if (start && text[0] !== text[0].trimStart() && before) change.update(from, change.to, [text[0].trimStart()]); return; }
  change.update({ line: from.line, ch: from.ch }, change.to, shape(text, width(before), start));
}

// Straightens the whole code by its brackets. Only the spaces in front of the lines change.
// It reads the program from the top itself, because the editor's own memory of a line can be older than its spaces.
export function straight(code, mode) {
  const { startState, StringStream } = window.CodeMirror, state = startState(mode); let moved = 0, last = '';
  return code.split('\n').map(line => {
    const text = line.trim(); if (!text) { mode.blankLine?.(state); return ''; }
    const inside = /^\s*template\s*<.*>$/.test(last) ? width(last) : mode.indent(state, text, line), n = /^#/.test(text) ? 0 : typeof inside === 'number' ? inside : Math.max(0, width(line) + moved);      // in a long comment, lines keep their place next to each other
    if (typeof inside === 'number') moved = n - width(line);
    const out = spaces(n) + line.trimStart(), s = new StringStream(out, STEP); while (!s.eol()) { mode.token(s, state); s.start = s.pos; }
    last = out; return out;
  });
}
// In Python the spaces are the meaning. So levels stay levels: each one becomes exactly 4 spaces, and a line that fits
// no level goes to the nearest one, because Python can't run it anyway.
export function straightPython(code) {
  const stack = [0]; let depth = 0, moved = 0, opened = false, quote = '';
  return code.split('\n').map(line => {
    const text = line.trim(), at = width(line), wasIn = depth > 0 || quote; let n = at;
    if (!text) return quote ? line : '';
    if (quote) n = null; else if (wasIn) n = Math.max(0, at + moved);
    else if (/^#/.test(text)) n = STEP * nearest(stack, at);
    else {
      if (at > stack.at(-1) && opened) stack.push(at);
      else { const k = nearest(stack, at); stack.length = k + 1; }
      n = STEP * (stack.length - 1); moved = n - at;
    }
    let rest = text;      // follow brackets and long strings, to know which lines only go on
    while (rest) {
      if (quote) { const e = rest.indexOf(quote); if (e < 0) break; rest = rest.slice(e + 3); quote = ''; continue; }
      const m = rest.match(/^(?:[^"'#()[\]{}]+|'''|"""|"(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?|#.*|[()[\]{}])/)[0]; rest = rest.slice(m.length);
      if (m === "'''" || m === '"""') quote = m; else if (/^[([{]$/.test(m)) depth++; else if (/^[)\]}]$/.test(m)) depth = Math.max(0, depth - 1);
    }
    if (!/^#/.test(text) && !quote && !depth) opened = /:$/.test(text.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""').replace(/#.*$/, '').trimEnd());
    return n === null ? line : spaces(n) + line.trimStart();
  }).join('\n').split('\n');
}
const nearest = (stack, at) => stack.reduce((best, w, i) => (Math.abs(w - at) < Math.abs(stack[best] - at) ? i : best), 0);

export function tidy(cm, lang) {
  const now = cm.getValue().split('\n'), next = lang === 'python' ? straightPython(cm.getValue()) : straight(cm.getValue(), cm.getMode()), at = cm.getCursor();
  cm.operation(() => {
    next.forEach((l, i) => { if (l !== now[i]) cm.replaceRange(blank(l) ? '' : lead(l), { line: i, ch: 0 }, { line: i, ch: blank(l) ? now[i].length : lead(now[i]).length }, '+tidy'); });
    cm.setCursor({ line: at.line, ch: Math.max(0, at.ch + lead(next[at.line]).length - lead(now[at.line]).length) });
  });
}

export function setUp(cm, lang) {
  cm.setOption('tabSize', STEP); cm.setOption('indentUnit', STEP); cm.setOption('indentWithTabs', false);
  cm.setOption('extraKeys', { Tab: tab, 'Shift-Tab': c => c.indentSelection('subtract'), Backspace: backspace, 'Shift-Backspace': backspace, Enter: c => enter(c, lang()), "'}'": c => (lang() === 'python' ? Pass : brace(c)) });
  cm.addKeyMap({ "'{'": letter('{'), "'('": letter('('), "'['": letter('[') });
  cm.on('beforeChange', paste);
}
