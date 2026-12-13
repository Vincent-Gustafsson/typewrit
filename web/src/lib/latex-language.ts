import * as monaco from "monaco-editor";

// Small LaTeX tokenizer (Monarch), first from mockup/src/MonacoEditor.svelte. Token names map to
// monaco-theme.ts: keyword = commands (purple), delimiter = braces (red), string = math (blue),
// comment. Math keeps its structure: inside $…$, $$…$$, \(…\), \[…\] and math environments
// (equation, align, …) the text is tinted as math, but commands and braces keep their colours.
const mathEnvs = /((?:equation|align|alignat|gather|multline|flalign|eqnarray|displaymath|math)\*?)/.source;

export function registerLatex() {
  if (monaco.languages.getLanguages().some((l) => l.id === "latex")) return;
  monaco.languages.register({ id: "latex", extensions: [".tex", ".bib"] });
  monaco.languages.setMonarchTokensProvider("latex", {
    tokenizer: {
      root: [
        [/%.*$/, "comment"],
        [/\$\$/, { token: "string", next: "@displaymath" }],
        [/\$/, { token: "string", next: "@math" }],
        [/\\\(/, { token: "string", next: "@parenmath" }],
        [/\\\[/, { token: "string", next: "@bracketmath" }],
        [new RegExp(`(\\\\begin)(\\{)${mathEnvs}(\\})`), ["keyword", "delimiter", "", { token: "delimiter", next: "@envmath" }]],
        [/\\[a-zA-Z@]+\*?/, "keyword"],
        [/\\./, "keyword"],
        [/@\w+/, "keyword"],
        [/[{}\[\]]/, "delimiter"],
      ],
      // Each kind of math ends its own way; the inside is the same
      math: [[/\$/, { token: "string", next: "@pop" }], { include: "@mathbody" }],
      displaymath: [[/\$\$/, { token: "string", next: "@pop" }], { include: "@mathbody" }],
      parenmath: [[/\\\)/, { token: "string", next: "@pop" }], { include: "@mathbody" }],
      bracketmath: [[/\\\]/, { token: "string", next: "@pop" }], { include: "@mathbody" }],
      envmath: [
        [new RegExp(`(\\\\end)(\\{)${mathEnvs}(\\})`), ["keyword", "delimiter", "", { token: "delimiter", next: "@pop" }]],
        { include: "@mathbody" },
      ],
      mathbody: [
        [/%.*$/, "comment"],
        [/\\[a-zA-Z@]+\*?/, "keyword"],
        [/\\./, "keyword"],
        [/[{}\[\]]/, "delimiter"],
        [/[^\\$%{}\[\]]+/, "string"],
        [/\$/, "string"],
      ],
    },
  });
  monaco.languages.setLanguageConfiguration("latex", {
    comments: { lineComment: "%" },
    brackets: [["{", "}"], ["[", "]"], ["(", ")"]],
    autoClosingPairs: [{ open: "{", close: "}" }, { open: "[", close: "]" }, { open: "$", close: "$" }],
  });
}
