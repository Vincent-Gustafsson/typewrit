// Errors from a LaTeX log (from the PoC, see "Compiling" in AGENTS.md).
// Most look like "./main.tex:3: Undefined control sequence." (-file-line-error).
// Some still use the old "! message" form with the line on a later "l.<n>" line
// (e.g. a missing .sty), and errors at end of file have no line at all (line: null).
// line undefined: not about the source at all (a timeout, a missing main file, …).
// Also Typst's diagnostics, which have exact ranges
export type LatexError = { line?: number | null; msg: string; file?: string; col?: number; endLine?: number; endCol?: number };

export function parseLog(log: string): LatexError[] {
  const found: (LatexError & { stop?: boolean })[] = [];
  for (const text of log.split('\n')) {
    let m;
    if ((m = text.match(/^\.\/(.+?):(\d+): (.*)$/) ?? text.match(/^!()() (.*)$/))) {
      const msg = m[3].trim();
      if (msg.startsWith('==>')) continue; // latexmk's "Fatal error occurred" footer
      found.push({ file: m[1] || undefined, line: m[2] ? +m[2] : null, msg, stop: msg === 'Emergency stop.' });
    } else if ((m = text.match(/^l\.(\d+) /)) && found.at(-1)?.line === null) {
      found.at(-1)!.line = +m[1];
    } else if ((m = text.match(/^\*\*\* \((.*)\)$/)) && found.at(-1)?.stop) {
      found.at(-1)!.msg = m[1]; // e.g. "job aborted, no legal \end found"
    }
  }
  // "Emergency stop." only means TeX gave up after the error before it: lend it its line, drop it
  const errors: LatexError[] = [];
  for (const { stop, ...e } of found) {
    if (stop && errors.length) errors.at(-1)!.line ??= e.line;
    else errors.push(e);
  }
  if (!errors.length) errors.push({ msg: log.trim().split('\n').at(-1) || 'Compile failed' });
  return errors;
}
