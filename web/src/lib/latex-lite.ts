// A toy LaTeX-to-HTML preview for the login page's demo card. Not a LaTeX implementation.

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const SYM: Record<string, string> = {
  '\\alpha': 'α', '\\beta': 'β', '\\omega': 'ω', '\\pi': 'π', '\\circ': '°', '\\cdot': '·',
  '\\infty': '∞', '\\to': '→', '\\leq': '≤', '\\geq': '≥',
};

const math = (m: string) => m
  .replace(/\\[a-zA-Z]+/g, (c) => SYM[c] ?? '')
  .replace(/_\{?([a-zA-Z0-9]+)\}?/g, '<sub>$1</sub>')
  .replace(/\^\{?([a-zA-Z0-9°]+)\}?/g, '<sup>$1</sup>');

function inline(s: string) {
  return esc(s)
    .replace(/\\%/g, '%')
    .replace(/\$([^$]+)\$/g, (_, m: string) => `<i>${math(m)}</i>`)
    .replace(/\\textbf\{([^}]*)\}/g, '<b>$1</b>')
    .replace(/\\(emph|textit)\{([^}]*)\}/g, '<i>$2</i>')
    .replace(/\\LaTeX\{?\}?/g, 'L<sup>a</sup>T<sub>e</sub>X')
    .replace(/~/g, ' ')
    .replace(/\\[a-zA-Z]+\*?(\{[^}]*\})?/g, '');
}

export function preview(src: string) {
  const lines = src.replace(/(^|[^\\])%.*$/gm, '$1').split('\n');
  let html = '';
  let para: string[] = [];
  let sec = 0;
  let inList = false;
  const flush = () => {
    if (para.length) html += `<p>${inline(para.join(' '))}</p>`;
    para = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    let m: RegExpMatchArray | null;
    if (!line) { flush(); continue; }
    if ((m = line.match(/^\\title\{(.*)\}$/))) { flush(); html += `<h1>${inline(m[1])}</h1>`; }
    else if ((m = line.match(/^\\author\{(.*)\}$/))) { flush(); html += `<p class="author">${inline(m[1].replace(/\\and/g, '·'))}</p>`; }
    else if ((m = line.match(/^\\section\*?\{(.*)\}$/))) { flush(); html += `<h2><span>${++sec}</span>${inline(m[1])}</h2>`; }
    else if (line === '\\begin{itemize}') { flush(); html += '<ul>'; inList = true; }
    else if (line === '\\end{itemize}') { html += '</ul>'; inList = false; }
    else if ((m = line.match(/^\\item\s*(.*)$/)) && inList) { html += `<li>${inline(m[1])}</li>`; }
    else if (/^\\(documentclass|usepackage|begin\{document\}|end\{document\}|maketitle)/.test(line)) { flush(); }
    else para.push(line);
  }
  flush();
  return html;
}
