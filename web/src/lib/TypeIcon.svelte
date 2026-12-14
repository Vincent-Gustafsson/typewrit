<script lang="ts">
  import type { ProjectType } from './api';

  let { type, size = 24 }: { type: ProjectType; size?: number } = $props();

  const info: Record<ProjectType, { label: string; text: string }> = {
    latex: { label: 'LaTeX', text: 'TeX' },
    typst: { label: 'Typst', text: 'Ty' },
    markdown: { label: 'Markdown', text: 'Md' },
  };
</script>

<span class="type-icon {type}" role="img" aria-label="{info[type].label} project" title={info[type].label} style:--s="{size}px">{info[type].text}</span>

<style>
  .type-icon {
    flex: none; display: inline-flex; align-items: center; justify-content: center; width: var(--s); height: var(--s);
    font: 700 calc(var(--s) * 0.46) / 1 'IBM Plex Sans', sans-serif; letter-spacing: -0.02em; color: #fff;
  }
  .latex { background: var(--type-latex); }
  .typst { background: var(--type-typst); }
  .markdown { background: var(--type-markdown); }
</style>
