// What the spell checker reads: the prose of one file. Everything that is not prose (LaTeX commands,
// math, code, labels, citation keys, paths) is replaced by spaces, so every offset in the result is
// also an offset in the file. Markdown and Typst go to Harper as they are: it has parsers for both.
export type SpellLanguage = 'plaintext' | 'markdown' | 'typst';
export type Prose = { text: string; language: SpellLanguage };

export function proseOf(fileLanguage: string, src: string): Prose | undefined {
  if (fileLanguage === 'markdown') return { text: src, language: 'markdown' };
  if (fileLanguage === 'typst') return { text: src, language: 'typst' };
  if (fileLanguage === 'latex') return { text: maskLatex(src), language: 'plaintext' };
}

// Same length, newlines kept (Harper uses them to see paragraphs)
const blank = (s: string) => s.replace(/[^\n]/g, ' ');

// Environments whose content is not prose (the star is part of the name)
const SKIPPED_ENVS = 'verbatim|lstlisting|minted|comment|filecontents|tikzpicture|thebibliography|equation|align|alignat|flalign|gather|multline|eqnarray|displaymath|math|split|array';

// Commands whose arguments are keys, paths, names or settings, never prose
const OPAQUE = new Set([
  'label', 'ref', 'eqref', 'pageref', 'autoref', 'cref', 'Cref', 'nameref', 'vref',
  'cite', 'citep', 'citet', 'citeauthor', 'citeyear', 'nocite', 'parencite', 'textcite', 'autocite', 'footcite',
  'input', 'include', 'includeonly', 'includegraphics', 'usepackage', 'RequirePackage', 'documentclass',
  'bibliography', 'bibliographystyle', 'addbibresource', 'graphicspath', 'url', 'texttt', 'verb',
  'begin', 'end', 'pagestyle', 'thispagestyle', 'pagenumbering', 'setlength', 'addtolength', 'setcounter', 'addtocounter', 'newcounter',
  'hspace', 'vspace', 'rule', 'geometry', 'hypersetup', 'lstset', 'definecolor', 'color', 'bibitem', 'newtheorem',
  'newcommand', 'renewcommand', 'providecommand', 'newenvironment', 'renewenvironment', 'DeclareMathOperator', 'def', 'let',
]);
// Only the first {argument} is not prose: \href{url}{the text}
const FIRST_ONLY = new Set(['href', 'textcolor', 'colorbox']);
// These take their arguments even when whitespace separates them: \newcommand{\x}  {text}
const SPACED = new Set(['newcommand', 'renewcommand', 'providecommand', 'newenvironment', 'renewenvironment', 'DeclareMathOperator', 'newtheorem']);

// The end of the {…} group that starts at i (braces balanced, \x skipped), or -1
function groupEnd(s: string, i: number) {
  let depth = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === '\\') k++;
    else if (s[k] === '{') depth++;
    else if (s[k] === '}' && --depth === 0) return k + 1;
    else if (s[k] === '\n' && s[k + 1] === '\n') return -1; // a paragraph break: it never closed
  }
  return -1;
}

// The end of the optional [...] argument that starts at i, or -1
function bracketEnd(s: string, i: number) {
  const close = s.indexOf(']', i);
  const nl = s.indexOf('\n', i);
  return close >= 0 && (nl < 0 || close < nl) ? close + 1 : -1;
}

export function maskLatex(src: string) {
  let s = src;
  const apply = (re: RegExp) => { s = s.replace(re, blank); };

  // Comments first, so nothing below sees commented-out text (\% is a percent sign)
  s = s.replace(/(^|[^\\])(%.*)$/gm, (_, before: string, comment: string) => before + blank(comment));

  // The preamble and what follows \end{document} are not the text
  const begin = s.indexOf('\\begin{document}');
  if (begin >= 0) s = blank(s.slice(0, begin + 16)) + s.slice(begin + 16);
  const end = s.indexOf('\\end{document}');
  if (end >= 0) s = s.slice(0, end) + blank(s.slice(end));

  apply(new RegExp(`\\\\begin\\{((?:${SKIPPED_ENVS})\\*?)\\}[\\s\\S]*?\\\\end\\{\\1\\}`, 'g'));
  apply(/\$\$[\s\S]*?\$\$/g);
  apply(/\\\[[\s\S]*?\\\]/g);
  apply(/\\\([\s\S]*?\\\)/g);
  apply(/(?<!\\)\$[^$]*?(?<!\\)\$/g);
  apply(/\\(?:verb\*?|lstinline|mintinline)(?:\[[^\]\n]*\])?([^\sA-Za-z{])[^\n]*?\1/g);

  // Commands, one by one: the name (and its [options]) always go; the {arguments} go too for the opaque ones
  const out = s.split('');
  const clear = (a: number, b: number) => { for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' '; };
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '\\') continue;
    const m = /^\\([A-Za-z]+)\*?/.exec(s.slice(i, i + 40));
    if (!m) {
      // \\ \, \; \! \- \/ and "\ " are spacing; \% \& \$ \# \_ \{ \} are the character itself
      if (/[\\,;:!\-/ ]/.test(s[i + 1] ?? '')) clear(i, i + 2);
      else clear(i, i + 1);
      i++;
      continue;
    }
    let at = i + m[0].length;
    if (FIRST_ONLY.has(m[1])) {
      const opt = s[at] === '[' ? bracketEnd(s, at) : -1;
      if (opt > 0) at = opt;
      const to = s[at] === '{' ? groupEnd(s, at) : -1;
      if (to > 0) at = to;
    } else if (OPAQUE.has(m[1])) {
      const spaced = SPACED.has(m[1]);
      for (;;) {
        let from = at;
        if (spaced) while (/\s/.test(s[from] ?? '')) from++;
        const to = s[from] === '[' ? bracketEnd(s, from) : s[from] === '{' ? groupEnd(s, from) : -1;
        if (to < 0) break;
        at = to;
      }
    } else {
      for (;;) {
        const to = s[at] === '[' ? bracketEnd(s, at) : -1;
        if (to < 0) break;
        at = to;
      }
    }
    clear(i, at);
    i = at - 1;
  }
  // The groups that are left only hold text; ~ is a space
  return out.join('').replace(/[{}~]/g, ' ');
}
