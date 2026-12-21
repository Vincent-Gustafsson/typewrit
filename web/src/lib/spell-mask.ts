// What the spell checker reads: the prose of one file. Everything that is not prose (LaTeX commands,
// math, code, labels, citation keys, paths) is replaced by spaces, so every offset in the result is
// also an offset in the file. Markdown and Typst go to Harper as they are: it has parsers for both.
// Hunspell (every other language) only knows words, so for it those two are masked here too.
import type { SpellLocale } from './spell';

export type SpellLanguage = 'plaintext' | 'markdown' | 'typst';
export type Prose = { text: string; language: SpellLanguage };

export function proseOf(fileLanguage: string, src: string, locale: SpellLocale): Prose | undefined {
  const harper = locale.startsWith('en');
  if (fileLanguage === 'markdown') return harper ? { text: src, language: 'markdown' } : { text: maskMarkdown(src), language: 'plaintext' };
  if (fileLanguage === 'typst') return harper ? { text: src, language: 'typst' } : { text: maskTypst(src), language: 'plaintext' };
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

export function maskMarkdown(src: string) {
  let s = src;
  for (const re of [
    /^---\n[\s\S]*?\n---(?=\n|$)/g, // front matter
    /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[`~]*[ \t]*$|(?![\s\S]))/gm, // fenced code
    /<!--[\s\S]*?-->/g,
    /\$\$[\s\S]*?\$\$/g,
    /(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g, // inline code
    /(?<![\\$])\$(?=\S)[^$\n]*?(?<=\S)\$(?!\d)/g, // inline math
    /\]\([^)\n]*\)/g, // link and image targets
    /^ {0,3}\[[^\]\n]+\]:.*$/gm, // reference definitions
    /\[\^[^\]\n]*\]/g, // footnote marks
    /<[^>\n]*>/g,
    /\b(?:https?:\/\/|www\.)[^\s)]+/g,
    /\S+@\S+\.\w+/g,
    /@[\w:-]+/g,
  ]) s = s.replace(re, blank);
  return s;
}

// Typst switches between markup (prose) and code: "#name(…)" is code, and a [content block] inside it is markup again
export function maskTypst(src: string) {
  const out = src.split('');
  const clear = (a: number, b: number) => { for (let k = a; k < b; k++) if (out[k] !== undefined && out[k] !== '\n') out[k] = ' '; };
  const after = (from: number, what: string) => { const at = src.indexOf(what, from); return at < 0 ? src.length : at + what.length; };
  const match = (re: RegExp, i: number) => { re.lastIndex = i; return re.exec(src)?.[0]; };
  const comment = (i: number) => (src.startsWith('//', i) ? (src.indexOf('\n', i) + 1 || src.length + 1) - 1 : src.startsWith('/*', i) ? after(i + 2, '*/') : i);

  function markup(i: number, inBlock: boolean): number {
    while (i < src.length) {
      const c = src[i];
      let end = i;
      const url = match(/https?:\/\/[^\s\])]+/y, i);
      if (url) end = i + url.length;
      else if (comment(i) > i) end = comment(i);
      else if (c === '`') { const ticks = match(/`+/y, i)!; end = ticks.length === 2 ? i + 2 : after(i + ticks.length, ticks); }
      else if (c === '$') { end = i + 1; while (end < src.length && src[end] !== '$') end += src[end] === '\\' ? 2 : 1; end++; }
      else if (c === '\\') end = i + 2;
      else if (c === '<' || c === '@') end = i + (match(c === '<' ? /<[\p{L}\p{N}_.:-]+>/uy : /@[\p{L}\p{N}_.:-]*[\p{L}\p{N}_]/uy, i)?.length ?? 0);
      else if (c === '#') { i = code(i); continue; }
      else if (c === ']' && inBlock) return i;
      if (end > i) { clear(i, end); i = end; }
      else i++;
    }
    return i;
  }
  // A [content block] from its "[": back to markup
  function block(i: number) {
    clear(i, i + 1);
    const end = markup(i + 1, true);
    clear(end, end + 1);
    return end + 1;
  }
  // A (…) or {…} from its opening bracket: all code, except content blocks inside it
  function group(i: number): number {
    const close = src[i] === '(' ? ')' : '}';
    clear(i, i + 1);
    for (let k = i + 1; k < src.length; ) {
      const c = src[k];
      if (c === close) { clear(k, k + 1); return k + 1; }
      if (c === '(' || c === '{') k = group(k);
      else if (c === '[') k = block(k);
      else {
        let end = comment(k);
        if (c === '"') { end = k + 1; while (end < src.length && src[end] !== '"') end += src[end] === '\\' ? 2 : 1; end++; }
        end = Math.max(end, k + 1);
        clear(k, end);
        k = end;
      }
    }
    return src.length;
  }
  function code(i: number): number {
    clear(i, i + 1);
    let k = i + 1;
    if (src[k] === '(' || src[k] === '{') return group(k);
    if (src[k] === '[') return block(k);
    const name = match(/[\p{L}_][\p{L}\p{N}_.-]*/uy, k);
    if (!name) return k;
    clear(k, k + name.length);
    k += name.length;
    // A statement runs to the end of its line; "if x > 1 [" up to its block
    const statement = /^(let|set|show|import|include)$/.test(name);
    if (statement || /^(if|for|while|context|return)$/.test(name))
      while (k < src.length && src[k] !== '\n' && (statement || (src[k] !== '[' && src[k] !== '{'))) {
        if (src[k] === '(' || src[k] === '{') k = group(k);
        else if (src[k] === '[') k = block(k);
        else { clear(k, k + 1); k++; }
      }
    if (statement) return k;
    for (;;) {
      if (src[k] === '(' || src[k] === '{') k = group(k);
      else if (src[k] === '[') k = block(k);
      else {
        const more = match(/\s*else(\s+if\b[^[{\n]*)?\s*(?=[[{])|\.[\p{L}_][\p{L}\p{N}_-]*/uy, k);
        if (!more) return k;
        clear(k, k + more.length);
        k += more.length;
      }
    }
  }
  markup(0, false);
  return out.join('');
}

// What a document says it is written in, used until someone picks a language for the project
export function documentLocale(fileLanguage: string, src: string): SpellLocale | undefined {
  // babel / polyglossia names, and Typst's and Markdown's language codes
  const named = (name: string): SpellLocale | undefined =>
    name === 'swedish' ? 'sv'
    : name === 'spanish' ? 'es'
    : /^(french|francais|frenchb|acadian)$/.test(name) ? 'fr'
    : /^(german|ngerman|germanb|austrian|naustrian|swissgerman|nswissgerman)$/.test(name) ? 'de'
    : /^(british|UKenglish|australian|newzealand)$/.test(name) ? 'en-GB'
    : /^(english|american|USenglish|canadian)$/.test(name) ? 'en-US'
    : undefined;
  const tag = (lang: string, region = ''): SpellLocale | undefined =>
    /^(sv|es|fr|de)(-|$)/i.test(lang) ? (lang.slice(0, 2).toLowerCase() as SpellLocale)
    : /^en/i.test(lang) ? (/gb|uk/i.test(`${lang} ${region}`) ? 'en-GB' : 'en-US') : undefined;
  const head = src.slice(0, 20_000);
  if (fileLanguage === 'latex') {
    const preamble = head.replace(/(^|[^\\])%.*$/gm, '$1').split('\\begin{document}')[0];
    const poly = /\\set(?:default|main)language(?:\[([^\]]*)\])?\{(\w+)\}/.exec(preamble);
    if (poly) return (poly[2] === 'english' && /british|uk/i.test(poly[1] ?? '') && 'en-GB') || named(poly[2]);
    if (!/\{(babel|polyglossia)\}/.test(preamble)) return;
    const options = [...preamble.matchAll(/\\(?:documentclass|usepackage)\s*\[([^\]]*)\]\s*\{(?:\w+)\}/g)]
      .flatMap((m) => m[1].split(',').map((o) => o.trim()));
    const main = options.find((o) => o.startsWith('main='));
    // babel: without main=, the last language named is the document's
    return main ? named(main.slice(5).trim()) : options.map(named).filter(Boolean).at(-1);
  }
  if (fileLanguage === 'typst') {
    const set = head.replace(/(^|[^:])\/\/.*$/gm, '$1');
    const lang = /#set\s+text\s*\([\s\S]{0,200}?\blang:\s*"([a-zA-Z-]+)"/.exec(set);
    if (lang) return tag(lang[1], /#set\s+text\s*\([\s\S]{0,200}?\bregion:\s*"(\w+)"/.exec(set)?.[1]);
  }
  if (fileLanguage === 'markdown') {
    const front = /^---\n([\s\S]*?)\n---/.exec(head)?.[1];
    const lang = front && /^lang:\s*["']?([a-zA-Z-]+)/m.exec(front);
    if (lang) return tag(lang[1]);
  }
}
