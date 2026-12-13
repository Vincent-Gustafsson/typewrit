<script lang="ts">
  // /p/:id: files | editor | preview. The files are the project's Yjs document, owned by the server (Hocuspocus over /collab).
  import { onDestroy, tick } from 'svelte';
  import { Splitter, Button, InlineLoading, InlineNotification, Link } from 'carbon-components-svelte';
  import { ContextMenu, ContextMenuOption, ContextMenuDivider, ContextMenuRadioGroup } from 'carbon-components-svelte';
  import ArrowLeft from 'carbon-icons-svelte/lib/ArrowLeft.svelte';
  import ArrowsHorizontal from 'carbon-icons-svelte/lib/ArrowsHorizontal.svelte';
  import Settings from 'carbon-icons-svelte/lib/Settings.svelte';
  import { HocuspocusProvider, WebSocketStatus } from '@hocuspocus/provider';
  import * as Y from 'yjs';
  import Editor from './Editor.svelte';
  import FileTree from './FileTree.svelte';
  import FilePreview from './FilePreview.svelte';
  import QuickOpen from './QuickOpen.svelte';
  import EditorToolbar from './EditorToolbar.svelte';
  import SymbolPalette from './SymbolPalette.svelte';
  import { kits, languageOf } from '../lib/kits';
  import { editorSettings, fontSizes } from '../lib/editor-settings';
  import { api, json, type Project } from '../lib/api';
  import { getToken } from '../lib/auth';

  export let id: string;
  export let theme: string;
  export let user: { id: string; name: string };
  export let onproject: (p: Project | undefined) => void = () => {};

  let project: Project | undefined;
  let notFound = false;
  function loadProject() {
    api<Project>(`/projects/${id}`)
      .then((p) => {
        project = p;
        onproject(p);
        document.title = `${p.name} · typewrit`;
      })
      .catch(() => (notFound = true));
  }
  loadProject();
  onDestroy(() => {
    onproject(undefined);
    document.title = 'typewrit · Writing reports can be fun';
  });

  let status: WebSocketStatus = WebSocketStatus.Connecting;
  let synced = false;
  const provider = new HocuspocusProvider({
    url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/collab`,
    name: id,
    token: getToken, // a function, so a reconnect gets a fresh token
    onStatus: (e) => (status = e.status),
    onSynced: () => (synced = true),
    onAuthenticationFailed: () => (notFound = true),
    onStateless: ({ payload }) => onMessage(JSON.parse(payload)),
  });
  onDestroy(() => provider.destroy());
  provider.setAwarenessField('user', { id: user.id, name: user.name });
  $: provider.setAwarenessField('file', current);

  function onMessage(msg: { type: string }) {
    if (msg.type === 'project') loadProject();
  }

  // --- The files, and the one that's open (remembered per project) ---
  let files: Y.Map<unknown> | undefined;
  let changes = 0; // bumped on every change to the map, so the lines below re-run
  let current = '';
  $: if (synced && project && !files) {
    files = provider.document.getMap('files');
    files.observe(() => changes++);
    const last = localStorage.getItem(`typewrit-open:${id}`);
    current = last && files.has(last) ? last : project.mainFile;
  }
  $: entry = files && changes >= 0 ? files.get(current) : undefined;
  $: text = entry instanceof Y.Text ? entry : undefined;
  $: upload = entry && !(entry instanceof Y.Text) ? (entry as { blob: string; size: number }) : undefined;
  // The open file was deleted, here or by someone else
  $: if (files && changes >= 0 && current && !files.has(current)) {
    const next = files.has(project!.mainFile) ? project!.mainFile : [...files.keys()].sort()[0];
    if (next) current = next;
  }

  function openFile(path: string) {
    current = path;
    localStorage.setItem(`typewrit-open:${id}`, path);
  }
  function renamed(from: string, to: string) {
    if (current === from) openFile(to);
    if (project?.mainFile === from) setMain(to);
  }
  async function setMain(path: string) {
    project = await api<Project>(`/projects/${id}`, json('PATCH', { mainFile: path }));
  }

  let editor: Editor;
  $: lang = languageOf(current);
  $: kit = lang === 'plaintext' ? undefined : kits[lang];

  // --- File tree width in pixels (the Splitter works in percent) and folded or not. Remembered. ---
  const tree = JSON.parse(localStorage.getItem('typewrit-files') ?? '{}') as { px?: number; collapsed?: boolean };
  let treeSize = ((tree.px ?? 232) / window.innerWidth) * 100;
  let treeCollapsed = !!tree.collapsed;
  let treePx = tree.px ?? 232;
  function saveTree() {
    const px = Math.round((treeSize / 100) * window.innerWidth);
    if (px >= 160) treePx = px;
    localStorage.setItem('typewrit-files', JSON.stringify({ px: treePx, collapsed: treeCollapsed }));
  }
  $: treeCollapsed, saveTree();

  // --- Editor | preview: which side the editor is on, and its share. Remembered. ---
  let swapped = localStorage.getItem('typewrit-swapped') === '1';
  const editorShare = +(localStorage.getItem('typewrit-split') ?? 50);
  let split = swapped ? 100 - editorShare : editorShare; // the left pane's share
  const saveSplit = () => localStorage.setItem('typewrit-split', String(swapped ? 100 - split : split));
  function swap() {
    swapped = !swapped;
    split = 100 - split;
    localStorage.setItem('typewrit-swapped', swapped ? '1' : '0');
  }

  let gear: HTMLButtonElement | HTMLAnchorElement | null = null;
  let settingsOpen = false;
  let settingsX = 0;
  let settingsY = 0;
  function openSettings() {
    const r = gear!.getBoundingClientRect();
    settingsX = r.right - 208; // Carbon's menu is 13rem wide
    settingsY = r.bottom;
    settingsOpen = true;
  }

  let quickOpen = false;
  $: paths = files && changes >= 0 ? [...files.keys()] : [];
  async function goToFile(path: string) {
    openFile(path);
    await tick();
    editor?.focus();
  }

  function keydown(e: KeyboardEvent) {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'e') {
      e.preventDefault();
      if (files) quickOpen = true;
    }
    if (k === 's') e.preventDefault(); // everything is saved as you type
  }

  $: previewLabel = project?.type === 'markdown' ? 'Preview' : 'PDF';
</script>

<svelte:window on:keydown={keydown} />

{#if notFound}
  <div class="missing">
    <InlineNotification kind="info" lowContrast hideCloseButton title="Not found" subtitle="This project doesn't exist, or it isn't shared with you." />
    <Link href="/" icon={ArrowLeft}>All projects</Link>
  </div>
{:else}
{#snippet editorPane()}
  <section class="pane editor-pane">
    <div class="pane-bar">
      <span class="label file" title={current}>{current}</span>
      {#if text && files && kit}
        <span class="sep"></span>
        <EditorToolbar {editor} {kit} bind:symbolsOpen={$editorSettings.symbols} />
      {:else}
        <span class="fill"></span>
      {/if}
      {#if status !== WebSocketStatus.Connected && files}<span class="label offline">Reconnecting…</span>{/if}
      <Button kind="ghost" size="field" iconOnly icon={ArrowsHorizontal} tooltipPosition="bottom"
        iconDescription={swapped ? 'Editor on the left' : 'Editor on the right'} on:click={swap} />
      <Button kind="ghost" size="field" iconOnly icon={Settings} tooltipPosition="bottom" tooltipAlignment="end"
        iconDescription="Editor settings" bind:ref={gear} on:click={openSettings} />
      <ContextMenu target={gear} bind:open={settingsOpen} bind:x={settingsX} bind:y={settingsY}>
        <ContextMenuOption labelText="Minimap" selectable bind:selected={$editorSettings.minimap} />
        <ContextMenuOption labelText="Word wrap" selectable bind:selected={$editorSettings.wordWrap} />
        <ContextMenuDivider />
        <ContextMenuRadioGroup labelText="Font size" selectedId={String($editorSettings.fontSize)}>
          {#each fontSizes as f}
            <ContextMenuOption id={f.id} labelText="{f.label} text"
              on:click={() => ($editorSettings.fontSize = Number(f.id))} />
          {/each}
        </ContextMenuRadioGroup>
      </ContextMenu>
    </div>
    <div class="body">
      {#if text && files}
        <Editor bind:this={editor} {files} {text} path={current} mainFile={project?.mainFile ?? ''} awareness={provider.awareness ?? undefined} {theme} />
      {:else if upload}
        <FilePreview projectId={id} path={current} blob={upload.blob} size={upload.size} />
      {:else}
        <div class="waiting"><InlineLoading description="Opening…" /></div>
      {/if}
    </div>
    {#if text && files && kit && $editorSettings.symbols}
      <SymbolPalette {kit} onpick={(s) => editor?.insertSymbol(s)} onclose={() => ($editorSettings.symbols = false)} />
    {/if}
  </section>
{/snippet}

{#snippet previewPane()}
  <section class="pane preview-pane">
    <div class="pane-bar">
      <span class="label">{previewLabel}</span>
    </div>
    <div class="body preview-soon">
      <p>The preview comes in the next stages.</p>
    </div>
  </section>
{/snippet}

{#if quickOpen && project}
  <QuickOpen {paths} {current} mainFile={project.mainFile} onopen={goToFile} onclose={() => (quickOpen = false)} />
{/if}

<div class="shell">
<Splitter bind:size={treeSize} bind:collapsed={treeCollapsed} min="160px" max="480px" collapsedSize="48px"
  separatorLabel="Resize file tree" on:resize={saveTree}>
  <aside slot="start" class="files">
    {#if files && project}
      <FileTree projectId={id} {files} {current} mainFile={project.mainFile} type={project.type} collapsed={treeCollapsed}
        onopen={openFile} onmain={setMain} onrenamed={renamed}
        oncollapse={() => (treeCollapsed = true)} onexpand={() => (treeCollapsed = false)} />
    {/if}
  </aside>
  <div slot="end" class="split">
    <Splitter bind:size={split} min={20} max={80} separatorLabel="Resize editor and preview" on:resize={saveSplit}>
      <svelte:fragment slot="start">{@render (swapped ? previewPane : editorPane)()}</svelte:fragment>
      <svelte:fragment slot="end">{@render (swapped ? editorPane : previewPane)()}</svelte:fragment>
    </Splitter>
  </div>
</Splitter>
</div>
{/if}

<style>
  .missing { max-width: 1056px; margin: 0 auto; padding: 48px 16px; display: flex; flex-direction: column; align-items: flex-start; gap: 16px; }

  .shell {
    position: fixed; top: 3rem; left: 0; right: 0; bottom: 0;
    background: var(--cds-background); color: var(--cds-text-primary);
  }
  .shell :global(.bx--splitter) { height: 100%; }
  .files { display: block; height: 100%; overflow: hidden; }
  .split { height: 100%; }
  .pane { height: 100%; display: flex; flex-direction: column; min-width: 0; overflow: hidden; }
  .editor-pane, .preview-pane { background: var(--cds-layer-01); }
  .file { flex: 0 1 auto; max-width: 40%; min-width: 32px; }
  .fill { flex: 1; }
  .offline { flex: none; margin: 0 8px; color: var(--cds-text-helper); }
  .body { flex: 1; min-height: 0; position: relative; }
  .waiting { padding: 16px; }
  .preview-soon { background: var(--pdf-bg); display: grid; place-items: center; color: var(--cds-text-helper); font-size: 14px; }

  /* A grip on the splitter's line, only while the pointer is near (or dragging / keyboard focus) */
  .shell :global(.bx--splitter__separator::before) {
    content: ""; position: absolute; z-index: 1; top: 50%; left: 50%; transform: translate(-50%, -50%);
    width: 4px; height: 32px; border-radius: 2px;
    background: var(--cds-border-strong-01); opacity: 0;
    transition: opacity .15s, background-color .15s;
  }
  .shell :global(.bx--splitter__separator:hover::before),
  .shell :global(.bx--splitter__separator:focus-visible::before) { opacity: 1; }
  .shell :global(.bx--splitter__separator--hover::before),
  .shell :global(.bx--splitter--resizing > .bx--splitter__separator::before) { opacity: 1; background: var(--cds-interactive); }
</style>
