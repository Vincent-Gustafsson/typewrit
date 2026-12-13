import * as monaco from "monaco-editor";

// Small Typst tokenizer (Monarch), the same colours as LaTeX (monaco-theme.ts): keyword = code
// (#let, #set, #image…), headings, labels and references; string = math; delimiter = brackets; comment.
export function registerTypst() {
  if (monaco.languages.getLanguages().some((l) => l.id === "typst")) return;
  monaco.languages.register({ id: "typst", extensions: [".typ"] });
  monaco.languages.setMonarchTokensProvider("typst", {
    tokenizer: {
      root: [
        [/\/\/.*$/, "comment"],
        [/\/\*/, { token: "comment", next: "@blockComment" }],
        [/```/, { token: "string", next: "@rawBlock" }],
        [/`[^`]*`/, "string"],
        [/\$/, { token: "string", next: "@math" }],
        [/^\s*=+\s.*$/, "keyword"],
        [/#[a-zA-Z_][\w-]*(\.[a-zA-Z_][\w-]*)*/, "keyword"],
        [/<[\w:.-]+>/, "keyword"],
        [/@[\w:.-]+/, "keyword"],
        [/\\./, "keyword"],
        [/[\[\]{}()]/, "delimiter"],
      ],
      blockComment: [
        [/\*\//, { token: "comment", next: "@pop" }],
        [/[^*]+/, "comment"],
        [/\*/, "comment"],
      ],
      rawBlock: [
        [/```/, { token: "string", next: "@pop" }],
        [/[^`]+/, "string"],
        [/`/, "string"],
      ],
      math: [
        [/\$/, { token: "string", next: "@pop" }],
        [/\\./, "string"],
        [/\/\/.*$/, "comment"],
        [/[\[\]{}()]/, "delimiter"],
        [/[^$\\\[\]{}()/]+/, "string"],
        [/\//, "string"],
      ],
    },
  });
  monaco.languages.setLanguageConfiguration("typst", {
    comments: { lineComment: "//", blockComment: ["/*", "*/"] },
    brackets: [["{", "}"], ["[", "]"], ["(", ")"]],
    autoClosingPairs: [
      { open: "{", close: "}" },
      { open: "[", close: "]" },
      { open: "(", close: ")" },
      { open: "$", close: "$" },
      { open: '"', close: '"' },
    ],
  });
}
