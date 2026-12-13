// LaTeX autocompletion for Monaco. No language server: everything comes from a list of common
// commands below and from the project's own files (the Yjs document), scanned on each request:
//   \fr…            commands: the list, plus the project's \newcommand / \DeclareMathOperator
//   \begin{…        environments; inserts the whole block with its \end{…}
//   \end{…          the environment that's open at the cursor first
//   \ref{…          \label{}s from all .tex files (also \eqref, \autoref, \cref, \pageref, …)
//   \cite{…, …      keys of the @entries in the .bib files (and \bibitem{}s)
//   \includegraphics{…, \input{…, \include{…, \bibliography{…   paths from the file tree
//   \usepackage{…, \documentclass{…   common packages and classes
// TeX can redefine itself while it runs, so this is a good guess, not an understanding.
import * as monaco from 'monaco-editor';
import * as Y from 'yjs';

// --- The project's files, set by the editor that's open -----------------------------------------
let files: Y.Map<unknown> | undefined;
export const setCompletionFiles = (f: Y.Map<unknown> | undefined) => (files = f);

function texts(ext: RegExp) {
  const out: [string, string][] = [];
  for (const [path, v] of files ?? []) if (v instanceof Y.Text && ext.test(path)) out.push([path, v.toString()]);
  return out;
}
// TeX comments run from an unescaped % to the end of the line; labels in them don't count
const uncomment = (s: string) => s.replace(/(^|[^\\])%.*$/gm, '$1');

// --- The list. Arguments: {name} is a required one (a placeholder you Tab through). ---------------
// Rough order of how often they're used in a report; earlier ones are offered first.
type Cmd = [name: string, args: string, doc: string];
const commands: Cmd[] = [
  ['section', '{title}', 'Section'], ['subsection', '{title}', 'Subsection'], ['subsubsection', '{title}', 'Subsubsection'],
  ['paragraph', '{title}', 'Run-in heading'], ['chapter', '{title}', 'Chapter (report/book)'],
  ['label', '{key}', 'Label to refer to'], ['ref', '{key}', 'Reference by number'], ['eqref', '{key}', 'Equation reference (amsmath)'],
  ['autoref', '{key}', 'Reference with its name (hyperref)'], ['cref', '{key}', 'Clever reference (cleveref)'], ['pageref', '{key}', 'Page of a label'],
  ['cite', '{key}', 'Citation'], ['citep', '{key}', 'Citation in parentheses (natbib)'], ['citet', '{key}', 'Citation in the text (natbib)'],
  ['textcite', '{key}', 'Citation in the text (biblatex)'], ['parencite', '{key}', 'Citation in parentheses (biblatex)'],
  ['emph', '{text}', 'Emphasis'], ['textbf', '{text}', 'Bold'], ['textit', '{text}', 'Italic'], ['underline', '{text}', 'Underline'],
  ['texttt', '{text}', 'Monospace'], ['textsc', '{text}', 'Small caps'], ['textsuperscript', '{text}', 'Superscript text'],
  ['footnote', '{text}', 'Footnote'], ['url', '{url}', 'URL (url/hyperref)'], ['href', '{url}{text}', 'Link (hyperref)'],
  ['item', '', 'List item'], ['includegraphics', '{file}', 'Image (graphicx)'], ['caption', '{text}', 'Caption'],
  ['centering', '', 'Center the content'], ['input', '{file}', 'Insert another file'], ['include', '{file}', 'Insert a file on a new page'],
  ['usepackage', '{package}', 'Load a package'], ['documentclass', '{class}', 'Document class'],
  ['title', '{title}', 'Title'], ['author', '{name}', 'Author'], ['date', '{date}', 'Date'], ['maketitle', '', 'Print the title'],
  ['tableofcontents', '', 'Table of contents'], ['listoffigures', '', 'List of figures'], ['listoftables', '', 'List of tables'],
  ['appendix', '', 'Start the appendix'], ['bibliography', '{file}', 'Bibliography file (BibTeX)'],
  ['bibliographystyle', '{style}', 'Bibliography style (BibTeX)'], ['addbibresource', '{file.bib}', 'Bibliography file (biblatex)'],
  ['printbibliography', '', 'Print the bibliography (biblatex)'],
  ['newpage', '', 'New page'], ['clearpage', '', 'New page, after placing figures'], ['noindent', '', 'No indent'],
  ['vspace', '{length}', 'Vertical space'], ['hspace', '{length}', 'Horizontal space'], ['linewidth', '', 'Width of a line'],
  ['textwidth', '', 'Width of the text'], ['today', '', "Today's date"], ['LaTeX', '', 'The LaTeX logo'],
  ['newcommand', '{\\name}{definition}', 'Define a command'], ['renewcommand', '{\\name}{definition}', 'Redefine a command'],
  ['hline', '', 'Horizontal rule in a table'], ['toprule', '', 'Top rule (booktabs)'], ['midrule', '', 'Middle rule (booktabs)'],
  ['bottomrule', '', 'Bottom rule (booktabs)'], ['multicolumn', '{n}{align}{text}', 'Cell over several columns'],
  ['SI', '{value}{unit}', 'Number with unit (siunitx)'], ['si', '{unit}', 'Unit (siunitx)'], ['qty', '{value}{unit}', 'Quantity (siunitx 3)'],
  ['unit', '{unit}', 'Unit (siunitx 3)'], ['num', '{number}', 'Number (siunitx)'],
  // Math
  ['frac', '{num}{den}', 'Fraction'], ['dfrac', '{num}{den}', 'Fraction, display size'], ['sqrt', '{x}', 'Square root'],
  ['sum', '', 'Sum'], ['prod', '', 'Product'], ['int', '', 'Integral'], ['iint', '', 'Double integral'], ['oint', '', 'Contour integral'],
  ['lim', '', 'Limit'], ['infty', '', 'Infinity'], ['partial', '', 'Partial derivative'], ['nabla', '', 'Nabla'],
  ['cdot', '', 'Centered dot'], ['times', '', 'Times'], ['pm', '', 'Plus-minus'], ['approx', '', 'Approximately'],
  ['neq', '', 'Not equal'], ['leq', '', 'Less or equal'], ['geq', '', 'Greater or equal'], ['equiv', '', 'Equivalent'],
  ['propto', '', 'Proportional to'], ['to', '', 'Arrow (limits, maps)'], ['rightarrow', '', 'Right arrow'],
  ['Rightarrow', '', 'Implies'], ['leftrightarrow', '', 'Left-right arrow'], ['Leftrightarrow', '', 'If and only if'],
  ['in', '', 'Element of'], ['subset', '', 'Subset'], ['forall', '', 'For all'], ['exists', '', 'Exists'],
  ['left', '', 'Sized left delimiter'], ['right', '', 'Sized right delimiter'], ['quad', '', 'Space in math'],
  ['text', '{text}', 'Text in math (amsmath)'], ['mathrm', '{x}', 'Upright in math'], ['mathbf', '{x}', 'Bold in math'],
  ['mathcal', '{X}', 'Calligraphic'], ['mathbb', '{R}', 'Blackboard bold (amssymb)'], ['vec', '{x}', 'Vector arrow'],
  ['hat', '{x}', 'Hat'], ['bar', '{x}', 'Bar'], ['dot', '{x}', 'Time derivative'], ['ddot', '{x}', 'Second time derivative'],
  ['overline', '{x}', 'Line over'], ['operatorname', '{name}', 'Operator name (amsmath)'],
  ['sin', '', 'Sine'], ['cos', '', 'Cosine'], ['tan', '', 'Tangent'], ['arctan', '', 'Arctangent'], ['exp', '', 'Exponential'],
  ['ln', '', 'Natural log'], ['log', '', 'Logarithm'], ['max', '', 'Maximum'], ['min', '', 'Minimum'], ['arg', '', 'Argument'],
  ['Re', '', 'Real part'], ['Im', '', 'Imaginary part'], ['deg', '', 'Degree'], ['det', '', 'Determinant'],
  ['alpha', '', 'α'], ['beta', '', 'β'], ['gamma', '', 'γ'], ['delta', '', 'δ'], ['epsilon', '', 'ε'], ['varepsilon', '', 'ε'],
  ['zeta', '', 'ζ'], ['eta', '', 'η'], ['theta', '', 'θ'], ['kappa', '', 'κ'], ['lambda', '', 'λ'], ['mu', '', 'μ'],
  ['nu', '', 'ν'], ['xi', '', 'ξ'], ['pi', '', 'π'], ['rho', '', 'ρ'], ['sigma', '', 'σ'], ['tau', '', 'τ'], ['phi', '', 'φ'],
  ['varphi', '', 'φ'], ['chi', '', 'χ'], ['psi', '', 'ψ'], ['omega', '', 'ω'], ['Gamma', '', 'Γ'], ['Delta', '', 'Δ'],
  ['Theta', '', 'Θ'], ['Lambda', '', 'Λ'], ['Pi', '', 'Π'], ['Sigma', '', 'Σ'], ['Phi', '', 'Φ'], ['Psi', '', 'Ψ'], ['Omega', '', 'Ω'],
];

// Environments. body: what goes inside to start with ('item': a first \item).
type Env = [name: string, args: string, doc: string, body?: 'item'];
const environments: Env[] = [
  ['figure', '[h]', 'Figure (float)'], ['table', '[h]', 'Table (float)'], ['itemize', '', 'Bullet list', 'item'],
  ['enumerate', '', 'Numbered list', 'item'], ['equation', '', 'Numbered equation'], ['equation*', '', 'Equation without number'],
  ['align', '', 'Aligned equations (amsmath)'], ['align*', '', 'Aligned equations without numbers'], ['tabular', '{cols}', 'Table body'],
  ['center', '', 'Centered'], ['description', '', 'Description list', 'item'], ['abstract', '', 'Abstract'],
  ['quote', '', 'Quotation'], ['verbatim', '', 'Verbatim text'], ['minipage', '{width}', 'Box with its own width'],
  ['subfigure', '{width}', 'Subfigure (subcaption)'], ['gather', '', 'Centered equations (amsmath)'], ['cases', '', 'Cases (amsmath)'],
  ['matrix', '', 'Matrix (amsmath)'], ['pmatrix', '', 'Matrix in ( ) (amsmath)'], ['bmatrix', '', 'Matrix in [ ] (amsmath)'],
  ['split', '', 'Split equation (amsmath)'], ['lstlisting', '', 'Code (listings)'], ['minted', '{language}', 'Code (minted, needs shell escape)'],
  ['tikzpicture', '', 'Drawing (TikZ)'], ['axis', '', 'Plot axis (pgfplots)'], ['document', '', 'The document'],
  ['thebibliography', '{99}', 'Hand-written bibliography'], ['appendices', '', 'Appendices (appendix)'],
];

const packages = [
  'amsmath', 'amssymb', 'amsthm', 'graphicx', 'hyperref', 'geometry', 'babel', 'fontenc', 'inputenc', 'lmodern', 'microtype',
  'booktabs', 'siunitx', 'xcolor', 'float', 'caption', 'subcaption', 'cleveref', 'biblatex', 'natbib', 'csquotes',
  'tikz', 'pgfplots', 'listings', 'minted', 'enumitem', 'fancyhdr', 'titlesec', 'parskip', 'setspace', 'multirow',
  'tabularx', 'longtable', 'array', 'mathtools', 'physics', 'bm', 'url', 'appendix', 'pdfpages', 'xparse', 'calc',
  'wrapfig', 'placeins', 'todonotes', 'lipsum', 'mhchem', 'chemfig', 'circuitikz', 'algorithm2e', 'algorithmicx', 'tcolorbox',
];
const classes = ['article', 'report', 'book', 'letter', 'beamer', 'memoir', 'scrartcl', 'scrreprt', 'IEEEtran', 'revtex4-2'];

// --- Building completions ----------------------------------------------------------------------
const K = monaco.languages.CompletionItemKind;
const SNIPPET = monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet;
// A literal piece of a snippet: \ $ } would otherwise mean something to Monaco's snippet syntax
const lit = (s: string) => s.replace(/[\\$}]/g, '\\$&');

/** "{num}{den}" -> "{${1:num}}{${2:den}}"; "[h]" -> "[${1:h}]" */
function argSnippet(args: string, first = 1) {
  let i = first;
  return args.replace(/([{[])([^}\]]*)[}\]]/g, (_, open: string, label: string) => `${open}\${${i++}:${lit(label)}}${open === '{' ? '\\}' : ']'}`);
}

/** The whole block for an environment, entered right after "\begin{" (and before an auto-closed "}") */
function envSnippet([name, args, , body]: Env) {
  const inside = body === 'item' ? '\t\\\\item $0' : '\t$0';
  return `${lit(name)}\\}${argSnippet(args)}\n${inside}\n\\\\end{${lit(name)}\\}`;
}

// The environment still open at the end of `before` (for \end{)
function openEnv(before: string) {
  const stack: string[] = [];
  for (const m of uncomment(before).matchAll(/\\(begin|end)\{([^}]*)\}/g)) {
    if (m[1] === 'begin') stack.push(m[2]);
    else if (stack.at(-1) === m[2]) stack.pop();
  }
  return stack.at(-1);
}

function labels() {
  const out: { key: string; where: string }[] = [];
  for (const [path, text] of texts(/\.tex$/i)) {
    const lines = uncomment(text).split('\n');
    lines.forEach((line, i) => {
      for (const m of line.matchAll(/\\label\{([^}]+)\}/g)) out.push({ key: m[1], where: `${path}:${i + 1}  ${line.trim()}` });
    });
  }
  return out;
}

function bibKeys() {
  const out: { key: string; doc: string }[] = [];
  for (const [path, text] of texts(/\.bib$/i)) {
    for (const m of text.matchAll(/@(\w+)\s*\{\s*([^,\s]+)\s*,([\s\S]*?)(?=\n\s*@|$)/g)) {
      if (/^(comment|string|preamble)$/i.test(m[1])) continue;
      const field = (f: string) => m[3].match(new RegExp(`\\b${f}\\s*=\\s*[{"]+([^}"]*)`, 'i'))?.[1]?.trim();
      out.push({ key: m[2], doc: [field('title'), field('author'), field('year'), path].filter(Boolean).join(' · ') });
    }
  }
  for (const [path, text] of texts(/\.tex$/i))
    for (const m of uncomment(text).matchAll(/\\bibitem(?:\[[^\]]*\])?\{([^}]+)\}/g)) out.push({ key: m[1], doc: path });
  return out;
}

// \newcommand{\foo}[2]{…}, \renewcommand, \DeclareMathOperator{\foo}{…}, \newenvironment{foo}
function projectDefinitions() {
  const cmds: Cmd[] = [];
  const envs: Env[] = [];
  for (const [path, text] of texts(/\.(tex|sty|cls)$/i)) {
    const t = uncomment(text);
    for (const m of t.matchAll(/\\(?:re)?newcommand\*?\s*\{?\\([a-zA-Z@]+)\}?\s*(?:\[(\d)\])?/g))
      cmds.push([m[1], Array.from({ length: +(m[2] ?? 0) }, (_, i) => `{#${i + 1}}`).join(''), `Defined in ${path}`]);
    for (const m of t.matchAll(/\\DeclareMathOperator\*?\s*\{\\([a-zA-Z]+)\}/g)) cmds.push([m[1], '', `Operator, defined in ${path}`]);
    for (const m of t.matchAll(/\\newenvironment\s*\{([^}]+)\}/g)) envs.push([m[1], '', `Defined in ${path}`]);
  }
  return { cmds, envs };
}

const refCommands = /^(ref|eqref|autoref|cref|Cref|pageref|nameref|vref|labelcref)$/;
const citeCommands = /^(cite|citep|citet|citeauthor|citeyear|parencite|textcite|autocite|footcite|nocite|fullcite)$/;
const images = /\.(png|jpe?g|pdf|eps|svg)$/i;

function provide(model: monaco.editor.ITextModel, position: monaco.Position): monaco.languages.CompletionList {
  const line = model.getLineContent(position.lineNumber);
  const before = line.slice(0, position.column - 1);
  const at = (startColumn: number, endColumn = position.column) =>
    new monaco.Range(position.lineNumber, startColumn, position.lineNumber, endColumn);
  // Monaco auto-closes "{": when the cursor sits right before that "}", replace it too, so a
  // completion that brings its own "}" doesn't leave two
  const closer = line[position.column - 1] === '}' ? 1 : 0;

  // Inside an argument: \name[opt]{typed  (for \cite also after a comma)
  const arg = before.match(/\\([a-zA-Z]+)\*?(?:\[[^\]]*\])*\{([^{}]*)$/);
  if (arg) {
    const [, cmd, typed] = arg;
    const lastPiece = typed.split(',').at(-1)!;
    const start = position.column - lastPiece.trimStart().length;
    const item = (label: string, kind: monaco.languages.CompletionItemKind, extra: Partial<monaco.languages.CompletionItem> = {}) =>
      ({ label, kind, insertText: label, range: at(start), ...extra }) as monaco.languages.CompletionItem;

    if (cmd === 'begin') {
      const { envs } = projectDefinitions();
      return {
        suggestions: [...environments, ...envs].map((e, i) =>
          item(e[0], K.Module, { insertText: envSnippet(e), insertTextRules: SNIPPET, detail: e[2], range: at(start, position.column + closer), sortText: String(i).padStart(4, '0') }),
        ),
      };
    }
    if (cmd === 'end') {
      const open = openEnv(model.getValueInRange(new monaco.Range(1, 1, position.lineNumber, start)));
      const names = [...new Set([open, ...environments.map((e) => e[0])].filter(Boolean))] as string[];
      return { suggestions: names.map((n, i) => item(n, K.Module, { insertText: `${n}}`, range: at(start, position.column + closer), sortText: String(i).padStart(4, '0'), detail: n === open ? 'Open here' : undefined })) };
    }
    if (refCommands.test(cmd)) return { suggestions: labels().map((l) => item(l.key, K.Reference, { detail: l.where })) };
    if (citeCommands.test(cmd)) return { suggestions: bibKeys().map((b) => item(b.key, K.Reference, { detail: b.doc })) };
    const paths = [...(files?.keys() ?? [])];
    if (cmd === 'includegraphics') return { suggestions: paths.filter((p) => images.test(p)).map((p) => item(p, K.File)) };
    if (/^(input|include|subfile)$/.test(cmd)) {
      // \include wants the name without .tex; \input takes either
      return { suggestions: paths.filter((p) => /\.tex$/i.test(p)).map((p) => item(cmd === 'include' ? p.replace(/\.tex$/i, '') : p, K.File)) };
    }
    if (cmd === 'bibliography') return { suggestions: paths.filter((p) => /\.bib$/i.test(p)).map((p) => item(p.replace(/\.bib$/i, ''), K.File)) };
    if (cmd === 'addbibresource') return { suggestions: paths.filter((p) => /\.bib$/i.test(p)).map((p) => item(p, K.File)) };
    if (/^(usepackage|RequirePackage)$/.test(cmd)) return { suggestions: packages.map((p, i) => item(p, K.Module, { sortText: String(i).padStart(4, '0') })) };
    if (cmd === 'documentclass') return { suggestions: classes.map((c, i) => item(c, K.Module, { sortText: String(i).padStart(4, '0') })) };
    return { suggestions: [] };
  }

  // A command: \fr
  const name = before.match(/\\([a-zA-Z@]*)$/);
  if (name) {
    const start = position.column - name[1].length;
    const { cmds } = projectDefinitions();
    const seen = new Set<string>();
    const suggestions: monaco.languages.CompletionItem[] = [];
    // \begin and \end first-class: \begin offers the environments right away
    suggestions.push({
      label: 'begin', kind: K.Keyword, detail: 'Environment', range: at(start), sortText: '0000',
      insertText: 'begin{', command: { id: 'editor.action.triggerSuggest', title: 'Environments' },
    });
    seen.add('begin');
    [...cmds, ...commands].forEach(([n, args, doc], i) => {
      if (seen.has(n)) return;
      seen.add(n);
      suggestions.push({
        label: n, kind: args ? K.Function : K.Constant, detail: doc, range: at(start),
        insertText: lit(n) + argSnippet(args), insertTextRules: SNIPPET, sortText: String(i + 1).padStart(4, '0'),
        // After e.g. \ref{ or \includegraphics{, show what fits in there
        ...(/^(ref|eqref|autoref|cref|cite\w*|includegraphics|input|include|usepackage|documentclass)$/.test(n)
          ? { insertText: `${lit(n)}{$0\\}`, command: { id: 'editor.action.triggerSuggest', title: 'Suggest' } }
          : {}),
      });
    });
    return { suggestions };
  }
  return { suggestions: [] };
}

let registered = false;
export function registerLatexCompletion() {
  if (registered) return;
  registered = true;
  monaco.languages.registerCompletionItemProvider('latex', {
    triggerCharacters: ['\\', '{', ','],
    provideCompletionItems: (model, position) => provide(model, position),
  });
}
