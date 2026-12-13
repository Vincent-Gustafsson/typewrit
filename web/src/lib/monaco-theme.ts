import * as monaco from "monaco-editor";

// Monaco doesn't read CSS variables, so rebuild a "carbon" theme from the current Carbon tokens.
// Syntax colours from design/DESIGN.md (LaTeX syntax colors).
const cssVar = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || undefined;
const hex = (c?: string) => {
  if (!c) return undefined;
  if (c.startsWith("#")) return c.length === 4 ? "#" + [...c.slice(1)].map((x) => x + x).join("") : c;
  const m = c.match(/\d+(\.\d+)?/g);
  if (!m) return undefined;
  return "#" + m.slice(0, 3).map((n) => Math.round(+n).toString(16).padStart(2, "0")).join("");
};

export function applyCarbonTheme(t: string) {
  const dark = t === "g90" || t === "g100";
  monaco.editor.defineTheme("carbon", {
    base: dark ? "vs-dark" : "vs",
    inherit: true,
    rules: dark
      ? [
          { token: "keyword", foreground: "be95ff" },
          { token: "string", foreground: "78a9ff" },
          { token: "comment", foreground: "8d8d8d", fontStyle: "italic" },
          { token: "delimiter", foreground: "ff8389" },
        ]
      : [
          { token: "keyword", foreground: "8a3ffc" },
          { token: "string", foreground: "0f62fe" },
          { token: "comment", foreground: "6f6f6f", fontStyle: "italic" },
          { token: "delimiter", foreground: "da1e28" },
        ],
    colors: Object.fromEntries(Object.entries({
      "editor.background": hex(cssVar("--cds-layer-01")),
      "editor.foreground": hex(cssVar("--cds-text-primary")),
      "editorLineNumber.foreground": hex(cssVar("--cds-text-helper")),
      "editorLineNumber.activeForeground": hex(cssVar("--cds-text-primary")),
      "editor.lineHighlightBackground": hex(cssVar("--cds-layer-hover-01")),
      "editor.selectionBackground": dark ? "#0f62fe66" : "#d0e2ff",
      "editorCursor.foreground": hex(cssVar("--cds-focus")) ?? "#0f62fe",
      "editorGutter.background": hex(cssVar("--cds-layer-01")),
      "minimap.background": hex(cssVar("--cds-layer-01")),
      "scrollbarSlider.background": dark ? "#6f6f6f66" : "#c6c6c699",
      ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [`editorBracketHighlight.foreground${i}`, dark ? "#ff8389" : "#da1e28"])),
    }).filter((e): e is [string, string] => !!e[1])), // Monaco wants no undefined colours
  });
  monaco.editor.setTheme("carbon");
}
