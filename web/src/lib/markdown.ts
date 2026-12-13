// Markdown to HTML for the preview: no raw HTML (collaborators can't inject scripts), footnotes, task lists, KaTeX
import MarkdownIt from 'markdown-it';
import { footnote } from '@mdit/plugin-footnote';
import { tasklist } from '@mdit/plugin-tasklist';
import { katex } from '@mdit/plugin-katex';
import 'katex/dist/katex.min.css';

export type RenderEnv = { image: (src: string) => string };

const md = new MarkdownIt({ html: false, linkify: true })
  .use(footnote)
  .use(tasklist, { disabled: true })
  .use(katex, { throwOnError: false, logger: () => 'ignore' as const });

// Each block remembers its source line: sync scroll and click-to-source
md.core.ruler.push('source_lines', (state) => {
  for (const t of state.tokens) if (t.map && t.nesting !== -1 && t.type !== 'inline') t.attrSet('data-line', String(t.map[0] + 1));
});

export const isExternal = (url: string) => /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(url);

const image = md.renderer.rules.image!;
md.renderer.rules.image = (tokens, idx, options, env, self) => {
  const t = tokens[idx];
  t.attrSet('src', (env as RenderEnv).image(String(t.attrGet('src') ?? '')));
  return image(tokens, idx, options, env, self);
};

const linkOpen = md.renderer.rules.link_open ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  if (isExternal(String(tokens[idx].attrGet('href') ?? ''))) {
    tokens[idx].attrSet('target', '_blank');
    tokens[idx].attrSet('rel', 'noopener noreferrer');
  }
  return linkOpen(tokens, idx, options, env, self);
};

export const renderMarkdown = (source: string, env: RenderEnv) => md.render(source, env);

/** A path written in a Markdown file, as a project path (relative to that file's folder) */
export function resolvePath(from: string, target: string) {
  let t = target.split(/[?#]/)[0];
  try { t = decodeURI(t); } catch {}
  const parts = t.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const p of t.split('/')) {
    if (p === '..') parts.pop();
    else if (p && p !== '.') parts.push(p);
  }
  return parts.join('/');
}
