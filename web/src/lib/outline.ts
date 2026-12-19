// The headings of one file, for the outline panel. Plain text scanning, no parser: comments and
// code blocks are skipped, everything else that looks like a heading counts.
export type Heading = { level: number; title: string; line: number };

const latexLevels: Record<string, number> = { part: 0, chapter: 1, section: 2, subsection: 3, subsubsection: 4, paragraph: 5, subparagraph: 6 };

// The text of the first {…} at `from`, braces balanced; the rest of the line if it never closes
function braced(s: string, from: number) {
  let depth = 0;
  for (let i = from; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === '{') depth++;
    else if (s[i] === '}' && --depth === 0) return s.slice(from + 1, i);
  }
  return s.slice(from + 1);
}

// \textbf{x} -> x, \label{…} gone, ~ -> space
const plainLatex = (t: string) =>
  t.replace(/\\label\{[^}]*\}/g, '').replace(/\\(?:textbf|textit|emph|texttt|textsc|underline)\{([^{}]*)\}/g, '$1')
    .replace(/\\[a-zA-Z]+\*?/g, '').replace(/[{}]/g, '').replace(/~/g, ' ').replace(/\s+/g, ' ').trim();

function latex(src: string) {
  const out: Heading[] = [];
  let verbatim = false;
  src.split('\n').forEach((raw, i) => {
    const line = raw.replace(/(^|[^\\])%.*$/, '$1');
    if (/\\begin\{(verbatim\*?|lstlisting|minted|comment)\}/.test(line)) verbatim = true;
    if (verbatim) {
      if (/\\end\{(verbatim\*?|lstlisting|minted|comment)\}/.test(line)) verbatim = false;
      return;
    }
    if (/^\s*\\(?:re)?newcommand|^\s*\\def\b/.test(line)) return;
    const m = line.match(/\\(part|chapter|section|subsection|subsubsection|paragraph|subparagraph)\*?\s*(?:\[[^\]]*\])?\s*\{/);
    if (!m) return;
    const title = plainLatex(braced(line, m.index! + m[0].length - 1));
    if (title) out.push({ level: latexLevels[m[1]], title, line: i + 1 });
  });
  return out;
}

function typst(src: string) {
  const out: Heading[] = [];
  let fence = false;
  src.split('\n').forEach((line, i) => {
    if (/^\s*```/.test(line)) fence = !fence;
    if (fence || /^\s*\/\//.test(line)) return;
    const eq = line.match(/^\s*(=+)\s+(.+?)\s*$/);
    if (eq) {
      const title = eq[2].replace(/\s*<[\w:.-]+>\s*$/, '').trim();
      if (title) out.push({ level: eq[1].length, title, line: i + 1 });
      return;
    }
    const fn = line.match(/#heading(?:\(([^)]*)\))?\s*\[(.*)\]/);
    if (fn) out.push({ level: +((fn[1] ?? '').match(/level:\s*(\d+)/)?.[1] ?? 1), title: fn[2].trim(), line: i + 1 });
  });
  return out;
}

function markdown(src: string) {
  const out: Heading[] = [];
  let fence = '';
  src.split('\n').forEach((line, i) => {
    const f = line.match(/^ {0,3}(```+|~~~+)/);
    if (f) fence = fence ? (f[1][0] === fence[0] ? '' : fence) : f[1][0];
    if (fence || f) return;
    const m = line.match(/^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (m && m[2]) out.push({ level: m[1].length, title: m[2], line: i + 1 });
  });
  return out;
}

export function outlineOf(language: string, src: string): Heading[] {
  const found = language === 'latex' ? latex(src) : language === 'typst' ? typst(src) : language === 'markdown' ? markdown(src) : [];
  // Indent by rank among the levels in use, so a paper that starts at \section isn't indented
  const used = [...new Set(found.map((h) => h.level))].sort((a, b) => a - b);
  return found.map((h) => ({ ...h, level: used.indexOf(h.level) }));
}

/** The heading the cursor is under: the last one at or above its line */
export function currentHeading(headings: Heading[], line: number) {
  let at = -1;
  headings.forEach((h, i) => { if (h.line <= line) at = i; });
  return at;
}
