<script lang="ts">
  // The formatting buttons in the editor's pane bar, for the open file's kind (lib/kits.ts). Always one
  // row: buttons that don't fit move, from the right, into "…", which also holds the other templates.
  import { Button, ContextMenu, ContextMenuOption, ContextMenuDivider } from 'carbon-components-svelte';
  import Undo from 'carbon-icons-svelte/lib/Undo.svelte';
  import Redo from 'carbon-icons-svelte/lib/Redo.svelte';
  import TextScale from 'carbon-icons-svelte/lib/TextScale.svelte';
  import TextBold from 'carbon-icons-svelte/lib/TextBold.svelte';
  import TextItalic from 'carbon-icons-svelte/lib/TextItalic.svelte';
  import FunctionMath from 'carbon-icons-svelte/lib/FunctionMath.svelte';
  import Omega from 'carbon-icons-svelte/lib/Omega.svelte';
  import Link from 'carbon-icons-svelte/lib/Link.svelte';
  import Tag from 'carbon-icons-svelte/lib/Tag.svelte';
  import Book from 'carbon-icons-svelte/lib/Book.svelte';
  import ImageIcon from 'carbon-icons-svelte/lib/Image.svelte';
  import Table from 'carbon-icons-svelte/lib/Table.svelte';
  import ListBulleted from 'carbon-icons-svelte/lib/ListBulleted.svelte';
  import ListNumbered from 'carbon-icons-svelte/lib/ListNumbered.svelte';
  import OverflowMenuHorizontal from 'carbon-icons-svelte/lib/OverflowMenuHorizontal.svelte';
  import Search from 'carbon-icons-svelte/lib/Search.svelte';
  import type Editor from './Editor.svelte';
  import type { Kit } from '../lib/kits';

  export let editor: Editor | undefined;
  export let kit: Kit;
  export let symbolsOpen: boolean;

  const snippetButtons: [string, string, any][] = [
    ['link', 'Link', Link],
    ['ref', 'Cross-reference', Tag],
    ['cite', 'Citation', Book],
    ['figure', 'Figure', ImageIcon],
    ['table', 'Table', Table],
    ['|', '', null],
    ['bullets', 'Bulleted list', ListBulleted],
    ['numbers', 'Numbered list', ListNumbered],
  ];

  type Item = { id: string; label: string; icon: any; run?: () => void };
  $: snippet = (label: string) => kit.snippets.find((s) => s.label === label);
  $: items = [
    { id: 'undo', label: 'Undo (Ctrl+Z)', icon: Undo, run: () => editor?.run('undo') },
    { id: 'redo', label: 'Redo (Ctrl+Y)', icon: Redo, run: () => editor?.run('redo') },
    '|',
    { id: 'style', label: 'Text style', icon: TextScale },
    '|',
    { id: 'bold', label: 'Bold (Ctrl+B)', icon: TextBold, run: () => editor?.wrap(...kit.bold) },
    { id: 'italic', label: 'Italic (Ctrl+I)', icon: TextItalic, run: () => editor?.wrap(...kit.italic) },
    '|',
    { id: 'math', label: 'Math', icon: FunctionMath, run: () => editor?.wrap(...kit.math) },
    { id: 'symbols', label: 'Symbols', icon: Omega, run: () => (symbolsOpen = !symbolsOpen) },
    '|',
    ...snippetButtons.flatMap(([id, label, icon]): (Item | '|')[] => {
      if (id === '|') return ['|'];
      const s = snippet(label);
      return s ? [{ id, label, icon, run: () => editor?.insert(s) }] : [];
    }),
    '|',
    { id: 'find', label: 'Find and replace (Ctrl+F)', icon: Search, run: () => editor?.run('actions.find') },
  ] as (Item | '|')[];

  // The "…" menu's templates: those without a button of their own (the math button is inline math)
  $: onToolbar = new Set([...snippetButtons.map(([, label]) => label), 'Inline math']);
  $: extra = kit.snippets.filter((s) => !onToolbar.has(s.label));

  // How many fit: buttons are 32px, separators 9px; "…" always stays
  const BUTTON = 32, SEP = 9;
  let width = 0;
  $: shown = fit(width, items);
  $: hidden = items.slice(shown).filter((i): i is Item => i !== '|');
  function fit(width: number, items: (Item | '|')[]) {
    let room = width - SEP - BUTTON;
    let n = 0;
    for (const i of items) {
      room -= i === '|' ? SEP : BUTTON;
      if (room < 0) break;
      n++;
    }
    while (n && items[n - 1] === '|') n--;
    return width ? n : items.length;
  }

  let styleButton: HTMLButtonElement | HTMLAnchorElement | null = null;
  let moreButton: HTMLButtonElement | HTMLAnchorElement | null = null;
  let menu: 'style' | 'more' | undefined;
  let open = false;
  let x = 0;
  let y = 0;
  function openMenu(which: 'style' | 'more', button: HTMLElement | null) {
    const r = button!.getBoundingClientRect();
    x = which === 'more' ? r.right - 208 : r.left; // Carbon's menu is 13rem wide
    y = r.bottom;
    menu = which;
    open = true;
  }
</script>

<div class="toolbar" role="toolbar" aria-label="Formatting" bind:clientWidth={width}>
  {#each items.slice(0, shown) as item}
    {#if item === '|'}
      <span class="sep"></span>
    {:else if item.id === 'style'}
      <Button kind="ghost" size="field" iconOnly icon={item.icon} iconDescription={item.label} tooltipPosition="bottom"
        bind:ref={styleButton} on:click={() => openMenu('style', styleButton)} />
    {:else}
      <Button kind="ghost" size="field" iconOnly icon={item.icon} iconDescription={item.label} tooltipPosition="bottom"
        isSelected={item.id === 'symbols' && symbolsOpen} on:click={() => item.run?.()} />
    {/if}
  {/each}
  <span class="sep"></span>
  <Button kind="ghost" size="field" iconOnly icon={OverflowMenuHorizontal} iconDescription="More" tooltipPosition="bottom"
    bind:ref={moreButton} on:click={() => openMenu('more', moreButton)} />
</div>

<ContextMenu target={menu === 'style' ? styleButton : moreButton} bind:open bind:x bind:y>
  {#if menu === 'style'}
    {#each kit.styles as st}
      <ContextMenuOption labelText={st.label} on:click={() => editor?.setHeading(st.level)} />
    {/each}
  {:else}
    {#each hidden as item}
      {#if item.id === 'style'}
        <ContextMenuOption labelText="Text style" icon={item.icon}>
          {#each kit.styles as st}
            <ContextMenuOption labelText={st.label} on:click={() => editor?.setHeading(st.level)} />
          {/each}
        </ContextMenuOption>
      {:else}
        <ContextMenuOption labelText={item.id === 'symbols' && symbolsOpen ? 'Hide symbols' : item.label.replace(/ \(.*\)$/, '')}
          icon={item.icon} on:click={() => item.run?.()} />
      {/if}
    {/each}
    {#if hidden.length}<ContextMenuDivider />{/if}
    {#each extra as s, i}
      {#if i && s.group !== extra[i - 1].group}<ContextMenuDivider />{/if}
      <ContextMenuOption labelText={s.label} on:click={() => editor?.insert(s)} />
    {/each}
  {/if}
</ContextMenu>

<style>
  .toolbar { flex: 1; min-width: 0; display: flex; align-items: center; overflow: hidden; }
  .toolbar :global(.bx--btn--icon-only) { width: 32px; height: 32px; min-height: 32px; }
  .toolbar .sep { margin: 0 4px; }
</style>
