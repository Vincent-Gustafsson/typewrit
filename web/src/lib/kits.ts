// What the editor's toolbar, Insert menu and symbol palette do, per kind of file (LaTeX, Typst, Markdown).
//
// Templates are plain text with boxes as ⟨1:text⟩ (⟨0⟩ is where the cursor ends up; the same number
// twice is typed once). toSnippet() escapes the rest for Monaco's snippet syntax. Indentation is a tab.

import * as Y from 'yjs';
import type { Sym } from './symbols';

export type Language = 'latex' | 'typst' | 'markdown';
// needs: the LaTeX package it uses, added to the main file's preamble if no file loads it
export type Snippet = { label: string; group: string; body: string; suggest?: boolean; needs?: string };
export type Style = { label: string; level: number | null };

export type Kit = {
  bold: [string, string];
  italic: [string, string];
  math: [string, string];
  styles: Style[];
  // The line as a heading of that level, or as plain text (null); an existing heading keeps its title
  heading(line: string, level: number | null): string;
  snippets: Snippet[];
  symbol(s: Sym): { text: string; pkg?: string };
  symbolText(s: Sym): string;
  mathHint: string;
};

const latexLevels = ['section', 'subsection', 'subsubsection', 'paragraph'];

const latex: Kit = {
  bold: ['\\textbf{', '}'],
  italic: ['\\textit{', '}'],
  math: ['$', '$'],
  styles: [
    { label: 'Normal text', level: null },
    { label: 'Section', level: 0 },
    { label: 'Subsection', level: 1 },
    { label: 'Subsubsection', level: 2 },
    { label: 'Paragraph', level: 3 },
  ],
  heading(line, level) {
    const m = line.match(/^(\s*)\\(?:chapter|section|subsection|subsubsection|paragraph)\*?\{(.*)\}\s*$/);
    const indent = m ? m[1] : line.match(/^\s*/)![0];
    const title = m ? m[2] : line.trim();
    return indent + (level === null ? title : `\\${latexLevels[level]}{${title}}`);
  },
  snippets: [
    { group: 'Structure', label: 'Section', body: String.raw`\section{⟨1:Title⟩}
⟨0⟩` },
    { group: 'Structure', label: 'Subsection', body: String.raw`\subsection{⟨1:Title⟩}
⟨0⟩` },
    { group: 'Structure', label: 'Footnote', body: String.raw`\footnote{⟨1:Text⟩}⟨0⟩` },

    { group: 'Floats', label: 'Figure', needs: 'graphicx', body: String.raw`\begin{figure}[h]
	\centering
	\includegraphics[width=0.8\linewidth]{⟨1:image⟩}
	\caption{⟨2:Caption⟩}
	\label{fig:⟨3:name⟩}
\end{figure}
⟨0⟩` },
    { group: 'Floats', label: 'Table', body: String.raw`\begin{table}[h]
	\centering
	\caption{⟨1:Caption⟩}
	\label{tab:⟨2:name⟩}
	\begin{tabular}{⟨3:lll⟩}
		\hline
		⟨4:A⟩ & ⟨5:B⟩ & ⟨6:C⟩ \\
		\hline
		⟨7:1⟩ & ⟨8:2⟩ & ⟨9:3⟩ \\
		\hline
	\end{tabular}
\end{table}
⟨0⟩` },

    { group: 'Lists', label: 'Bulleted list', body: String.raw`\begin{itemize}
	\item ⟨1:First⟩
	\item ⟨2:Second⟩
\end{itemize}
⟨0⟩` },
    { group: 'Lists', label: 'Numbered list', body: String.raw`\begin{enumerate}
	\item ⟨1:First⟩
	\item ⟨2:Second⟩
\end{enumerate}
⟨0⟩` },
    { group: 'Lists', label: 'Description list', body: String.raw`\begin{description}
	\item[⟨1:Term⟩] ⟨2:Description⟩
\end{description}
⟨0⟩` },

    { group: 'Math', label: 'Inline math', body: String.raw`$⟨1:x⟩$⟨0⟩` },
    { group: 'Math', label: 'Equation', body: String.raw`\begin{equation}
	⟨1:E = mc^2⟩
	\label{eq:⟨2:name⟩}
\end{equation}
⟨0⟩` },
    { group: 'Math', label: 'Equation without number', body: String.raw`\[
	⟨1:E = mc^2⟩
\]
⟨0⟩` },
    { group: 'Math', label: 'Aligned equations', needs: 'amsmath', body: String.raw`\begin{align}
	⟨1:a⟩ &= ⟨2:b⟩ \\
	⟨3:c⟩ &= ⟨4:d⟩
\end{align}
⟨0⟩` },

    { group: 'References', label: 'Citation', body: String.raw`\cite{⟨0⟩}`, suggest: true },
    { group: 'References', label: 'Cross-reference', body: String.raw`\ref{⟨0⟩}`, suggest: true },
    { group: 'References', label: 'Link', needs: 'hyperref', body: String.raw`\href{⟨1:https://⟩}{⟨2:text⟩}⟨0⟩` },
  ],
  symbol: (s) => ({ text: s.latex, pkg: s.pkg }),
  symbolText: (s) => s.latex,
  mathHint: 'Most of them only work in math, like $\\alpha$.',
};

const typst: Kit = {
  bold: ['*', '*'],
  italic: ['_', '_'],
  math: ['$', '$'],
  styles: [
    { label: 'Normal text', level: null },
    { label: 'Heading 1', level: 1 },
    { label: 'Heading 2', level: 2 },
    { label: 'Heading 3', level: 3 },
    { label: 'Heading 4', level: 4 },
  ],
  heading(line, level) {
    const m = line.match(/^(\s*)=+\s+(.*)$/);
    const indent = m ? m[1] : line.match(/^\s*/)![0];
    const title = m ? m[2] : line.trim();
    return indent + (level === null ? title : `${'='.repeat(level)} ${title}`);
  },
  snippets: [
    { group: 'Structure', label: 'Section', body: `= ⟨1:Title⟩
⟨0⟩` },
    { group: 'Structure', label: 'Subsection', body: `== ⟨1:Title⟩
⟨0⟩` },
    { group: 'Structure', label: 'Footnote', body: `#footnote[⟨1:Text⟩]⟨0⟩` },
    { group: 'Structure', label: 'Page break', body: `#pagebreak()
⟨0⟩` },

    { group: 'Floats', label: 'Figure', body: `#figure(
	image("⟨1:image.png⟩", width: 80%),
	caption: [⟨2:Caption⟩],
) <fig:⟨3:name⟩>
⟨0⟩` },
    { group: 'Floats', label: 'Table', body: `#figure(
	table(
		columns: ⟨1:3⟩,
		table.header[⟨2:A⟩][⟨3:B⟩][⟨4:C⟩],
		[⟨5:1⟩], [⟨6:2⟩], [⟨7:3⟩],
	),
	caption: [⟨8:Caption⟩],
) <tab:⟨9:name⟩>
⟨0⟩` },

    { group: 'Lists', label: 'Bulleted list', body: `- ⟨1:First⟩
- ⟨2:Second⟩
⟨0⟩` },
    { group: 'Lists', label: 'Numbered list', body: `+ ⟨1:First⟩
+ ⟨2:Second⟩
⟨0⟩` },
    { group: 'Lists', label: 'Description list', body: `/ ⟨1:Term⟩: ⟨2:Description⟩
⟨0⟩` },

    { group: 'Math', label: 'Inline math', body: `$⟨1:x⟩$⟨0⟩` },
    { group: 'Math', label: 'Equation', body: `$ ⟨1:E = m c^2⟩ $ <eq:⟨2:name⟩>
⟨0⟩` },
    { group: 'Math', label: 'Aligned equations', body: `$
	⟨1:a⟩ &= ⟨2:b⟩ \\
	⟨3:c⟩ &= ⟨4:d⟩
$
⟨0⟩` },

    { group: 'References', label: 'Citation', body: `@⟨1:key⟩⟨0⟩` },
    { group: 'References', label: 'Cross-reference', body: `@⟨1:label⟩⟨0⟩` },
    { group: 'References', label: 'Link', body: `#link("⟨1:https://⟩")[⟨2:text⟩]⟨0⟩` },
  ],
  symbol: (s) => ({ text: s.typst }),
  symbolText: (s) => s.typst,
  mathHint: 'Most of them only work in math, like $alpha$.',
};

const markdown: Kit = {
  bold: ['**', '**'],
  italic: ['*', '*'],
  math: ['$', '$'],
  styles: [
    { label: 'Normal text', level: null },
    { label: 'Heading 1', level: 1 },
    { label: 'Heading 2', level: 2 },
    { label: 'Heading 3', level: 3 },
    { label: 'Heading 4', level: 4 },
  ],
  heading(line, level) {
    const m = line.match(/^(\s*)#{1,6}\s+(.*)$/);
    const indent = m ? m[1] : line.match(/^\s*/)![0];
    const title = m ? m[2] : line.trim();
    return indent + (level === null ? title : `${'#'.repeat(level)} ${title}`);
  },
  snippets: [
    { group: 'Structure', label: 'Section', body: `## ⟨1:Title⟩
⟨0⟩` },
    { group: 'Structure', label: 'Subsection', body: `### ⟨1:Title⟩
⟨0⟩` },
    { group: 'Structure', label: 'Footnote', body: `[^⟨1:1⟩]⟨0⟩

[^⟨1:1⟩]: ⟨2:Text⟩` },
    { group: 'Structure', label: 'Quote', body: `> ⟨1:Quote⟩
⟨0⟩` },
    { group: 'Structure', label: 'Code block', body: '```⟨1:language⟩\n⟨2:code⟩\n```\n⟨0⟩' },
    { group: 'Structure', label: 'Horizontal line', body: `---
⟨0⟩` },

    { group: 'Floats', label: 'Figure', body: `![⟨2:Caption⟩](⟨1:image.png⟩)
⟨0⟩` },
    { group: 'Floats', label: 'Table', body: `| ⟨1:A⟩ | ⟨2:B⟩ | ⟨3:C⟩ |
| --- | --- | --- |
| ⟨4:1⟩ | ⟨5:2⟩ | ⟨6:3⟩ |
⟨0⟩` },

    { group: 'Lists', label: 'Bulleted list', body: `- ⟨1:First⟩
- ⟨2:Second⟩
⟨0⟩` },
    { group: 'Lists', label: 'Numbered list', body: `1. ⟨1:First⟩
2. ⟨2:Second⟩
⟨0⟩` },
    { group: 'Lists', label: 'Task list', body: `- [ ] ⟨1:First⟩
- [ ] ⟨2:Second⟩
⟨0⟩` },

    { group: 'Math', label: 'Inline math', body: String.raw`$⟨1:x⟩$⟨0⟩` },
    { group: 'Math', label: 'Equation', body: String.raw`$$
⟨1:E = mc^2⟩
$$
⟨0⟩` },

    { group: 'References', label: 'Link', body: `[⟨1:text⟩](⟨2:https://⟩)⟨0⟩` },
  ],
  // KaTeX: the LaTeX commands, no packages needed
  symbol: (s) => ({ text: s.latex }),
  symbolText: (s) => s.latex,
  mathHint: 'Most of them only work in math, like $\\alpha$.',
};

export const kits: Record<Language, Kit> = { latex, typst, markdown };

export function languageOf(path: string): Language | 'plaintext' {
  if (/\.(tex|sty|cls|ltx|dtx)$/i.test(path)) return 'latex';
  if (/\.typ$/i.test(path)) return 'typst';
  if (/\.(md|markdown)$/i.test(path)) return 'markdown';
  return 'plaintext';
}

// Load a LaTeX package in the main file's preamble, unless some file already loads it. Goes after the
// last \usepackage, or else after \documentclass. A normal edit, so collaborators see it and undo works.
export function usePackage(files: Y.Map<unknown>, mainFile: string, pkg: string) {
  const loads = new RegExp(String.raw`^[^%\n]*\\(usepackage|RequirePackage)\s*(\[[^\]]*\])?\s*\{[^}]*\b${pkg}\b`, 'm');
  for (const v of files.values()) if (v instanceof Y.Text && loads.test(v.toString())) return;
  const main = files.get(mainFile);
  if (!(main instanceof Y.Text)) return;
  const src = main.toString();
  const after = [...src.matchAll(/^[^%\n]*\\usepackage.*$/gm)].pop() ?? src.match(/^[^%\n]*\\documentclass.*$/m);
  if (!after) return;
  main.insert(after.index! + after[0].length, String.raw`
\usepackage{${pkg}}`);
}

export function toSnippet(body: string) {
  return body
    .split(/(⟨\d+(?::[^⟩]*)?⟩)/)
    .map((part, i) => {
      if (i % 2 === 0) return part.replace(/[\\$}]/g, (c) => '\\' + c);
      const [, n, text] = part.match(/⟨(\d+)(?::([^⟩]*))?⟩/)!;
      return text === undefined ? `$${n}` : `\${${n}:${text.replace(/[\\$}]/g, (c) => '\\' + c)}}`;
    })
    .join('');
}
