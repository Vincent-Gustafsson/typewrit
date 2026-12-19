<script lang="ts">
  // The Yjs map "files" (path -> Y.Text, or { blob, size } for uploads) as a tree. Folders aren't stored:
  // they're the "a/" in "a/b.tex"; a new empty folder only exists here ("drafts") until it gets a file.
  import { tick, onDestroy } from 'svelte';
  import { TreeView, Button, ContextMenu, ContextMenuOption, ContextMenuDivider, Modal, InlineNotification } from 'carbon-components-svelte';
  import DocumentAdd from 'carbon-icons-svelte/lib/DocumentAdd.svelte';
  import FolderAdd from 'carbon-icons-svelte/lib/FolderAdd.svelte';
  import Upload from 'carbon-icons-svelte/lib/Upload.svelte';
  import SidePanelClose from 'carbon-icons-svelte/lib/SidePanelClose.svelte';
  import ListBulleted from 'carbon-icons-svelte/lib/ListBulleted.svelte';
  import Document from 'carbon-icons-svelte/lib/Document.svelte';
  import ImageIcon from 'carbon-icons-svelte/lib/Image.svelte';
  import Folder from 'carbon-icons-svelte/lib/Folder.svelte';
  import OverflowMenuVertical from 'carbon-icons-svelte/lib/OverflowMenuVertical.svelte';
  import * as Y from 'yjs';
  import { api, type ProjectType } from '../lib/api';
  import { dropEntries, walk, picked, pack, type Dropped } from '../lib/folder';

  export let projectId: string;
  export let files: Y.Map<unknown>;
  export let current: string;
  export let mainFile: string | null;
  export let type: ProjectType;
  export let onopen: (path: string) => void;
  export let onmain: (path: string) => void;
  export let onrenamed: (from: string, to: string) => void;
  export let onmoving: ((moves: string[][]) => void) | undefined = undefined; // just before files are renamed or moved (comments note where their text is)
  export let ondeleted: ((paths: string[]) => void) | undefined = undefined;
  export let oncollapse: () => void;
  export let onexpand: () => void;
  export let onoutline: (() => void) | undefined = undefined; // the rail's Outline button (only for files that have an outline)
  export let collapsed = false;
  export let present: Record<string, string[]> = {}; // path -> colours of the others who have it open
  export let guest = false; // the demo: text files only, no server to keep uploads
  export let readonly = false; // a viewer: browse and open only

  const mainExt = { latex: 'tex', typst: 'typ', markdown: 'md' }[type];

  type Node = { id: string; text: string; path: string; folder: boolean; icon: any; nodes?: Node[] };
  let paths: string[] = [...files.keys()];
  files.observe(() => (paths = [...files.keys()]));
  let drafts: string[] = []; // new folders with nothing in them yet

  const iconOf = (p: string) => (/\.(png|jpe?g|gif|svg|webp|eps|pdf)$/i.test(p) ? ImageIcon : Document);
  function build(paths: string[], drafts: string[]): Node[] {
    const root: Node[] = [];
    for (const p of [...paths, ...drafts.map((d) => `${d}/`)]) {
      const parts = p.split('/');
      let level = root;
      parts.forEach((part, i) => {
        if (!part) return;
        const path = parts.slice(0, i + 1).join('/');
        const folder = i < parts.length - 1;
        let n = level.find((x) => x.path === path && x.folder === folder);
        if (!n) {
          n = folder
            ? { id: `dir:${path}`, text: part, path, folder, icon: Folder, nodes: [] }
            : { id: path, text: part, path, folder, icon: iconOf(path) };
          level.push(n);
        }
        if (folder) level = n.nodes!;
      });
    }
    const sort = (ns: Node[]) => {
      ns.sort((a, b) => +b.folder - +a.folder || a.text.localeCompare(b.text));
      ns.forEach((n) => n.nodes && sort(n.nodes));
      return ns;
    };
    return sort(root);
  }
  $: tree = build(paths, drafts);

  let expandedIds: string[] = [];
  const seen = new Set<string>();
  $: for (const p of [...paths, ...drafts.map((d) => `${d}/x`)]) {
    const parts = p.split('/');
    for (let i = 1; i < parts.length; i++) {
      const id = `dir:${parts.slice(0, i).join('/')}`;
      if (!seen.has(id)) {
        seen.add(id);
        expandedIds = [...expandedIds, id];
      }
    }
  }

  const folderOf = (n?: Node) => (!n ? '' : n.folder ? n.path : n.path.split('/').slice(0, -1).join('/'));
  const join = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);
  const isFolder = (path: string) => [...paths, ...drafts.map((d) => `${d}/`)].some((p) => p.startsWith(`${path}/`));
  const under = (folder: string, p: string) => p === folder || p.startsWith(`${folder}/`);

  function problemWith(path: string, except?: string) {
    const parts = path.split('/');
    if (!path || parts.some((x) => !x.trim() || x === '.' || x === '..') || path.startsWith('.typewrit'))
      return 'Not a valid name';
    if (path !== except && (files.has(path) || isFolder(path))) return 'That name is taken';
    return '';
  }

  let editing: { kind: 'new'; folder: string } | { kind: 'folder'; folder: string } | { kind: 'rename'; node: Node } | undefined;
  let name = '';
  let problem = '';

  async function startNew(folder = folderOf(menuNode ?? nodeOf(current))) {
    editing = { kind: 'new', folder };
    name = '';
    problem = '';
  }
  function startFolder(folder = folderOf(menuNode ?? nodeOf(current))) {
    editing = { kind: 'folder', folder };
    name = '';
    problem = '';
  }
  function startRename(node: Node) {
    editing = { kind: 'rename', node };
    name = node.text;
    problem = '';
  }

  function save() {
    if (!editing) return;
    if (editing.kind === 'new') {
      const path = join(editing.folder, name.trim());
      if ((problem = problemWith(path))) return;
      files.set(path, new Y.Text(''));
      editing = undefined;
      onopen(path);
      return;
    }
    if (editing.kind === 'folder') {
      const path = join(editing.folder, name.trim().replace(/\/+$/, ''));
      if ((problem = problemWith(path))) return;
      drafts = [...drafts, path];
      startNew(path); // and straight on to its first file
      return;
    }
    const { node } = editing;
    const to = join(node.path.split('/').slice(0, -1).join('/'), name.trim());
    if (to === node.path) return void (editing = undefined);
    if ((problem = problemWith(to))) return;
    move(node, to);
    editing = undefined;
  }

  // A Yjs type can't be moved: text gets a new Y.Text, an upload is just its { blob, size }
  function move(node: Node, to: string) {
    const moves = node.folder
      ? paths.filter((p) => p.startsWith(`${node.path}/`)).map((p) => [p, to + p.slice(node.path.length)])
      : [[node.path, to]];
    onmoving?.(moves);
    files.doc!.transact(() => {
      for (const [a, b] of moves) {
        const v = files.get(a);
        files.set(b, v instanceof Y.Text ? new Y.Text(v.toString()) : { ...(v as object) });
        files.delete(a);
      }
    });
    for (const [a, b] of moves) onrenamed(a, b);
    if (node.folder) drafts = drafts.map((d) => (under(node.path, d) ? to + d.slice(node.path.length) : d));
  }

  function onKey(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); save(); }
    if (e.key === 'Escape') editing = undefined;
  }
  function onLeave() {
    if (editing?.kind === 'rename') save();
    else if (editing && !name.trim()) editing = undefined;
  }
  function focus(node: HTMLInputElement) {
    requestAnimationFrame(() => {
      node.focus();
      const dot = node.value.lastIndexOf('.');
      node.setSelectionRange(0, dot > 0 ? dot : node.value.length);
    });
  }

  let deleting: Node | undefined;
  function remove() {
    const node = deleting!;
    const gone = node.folder ? paths.filter((p) => p.startsWith(`${node.path}/`)) : [node.path];
    files.doc!.transact(() => gone.forEach((p) => files.delete(p)));
    ondeleted?.(gone);
    if (node.folder) drafts = drafts.filter((d) => !under(node.path, d));
    deleting = undefined;
  }

  // Moving rows with pointer events, not native drag and drop, so our own card follows the pointer.
  // Files from the computer do come as native drag and drop (uploads) and use the same drop target.
  let dragged: Node | undefined;
  let dropTo: string | undefined; // the folder a drop would go to ('' is the top)
  let press: { node: Node; x: number; y: number } | undefined; // pressed, not moved far enough yet
  let card = { x: 0, y: 0 };

  function pointerDown(e: PointerEvent, node: Node) {
    if (e.button !== 0 || editing) return;
    press = { node, x: e.clientX, y: e.clientY };
  }
  function pointerMove(e: PointerEvent) {
    if (press && !dragged && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 4) {
      dragged = press.node;
      (document.activeElement as HTMLElement | null)?.blur();
    }
    if (!dragged) return;
    card = { x: e.clientX, y: e.clientY };
    const under_ = document.elementFromPoint(e.clientX, e.clientY);
    dropTo = under_ && treeEl.contains(under_) ? folderOf(nodeAt(under_)) : undefined;
  }
  function pointerUp() {
    const node = dragged;
    const folder = dropTo;
    endDrag();
    if (!node) return;
    // The release also clicks the row: swallow that one click
    const swallow = (e: Event) => e.stopPropagation();
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }));
    if (folder !== undefined) moveInto(node, folder);
  }
  function endDrag() {
    press = undefined;
    dragged = undefined;
    dropTo = undefined;
  }
  $: document.documentElement.classList.toggle('dragging-file', !!dragged);
  onDestroy(() => document.documentElement.classList.remove('dragging-file'));
  function moveInto(node: Node, folder: string) {
    const to = join(folder, node.text);
    if (to === node.path || under(node.path, folder)) return;
    if ((error = problemWith(to) && `There's already something called ${to}`)) return;
    move(node, to);
  }
  function dropFiles(e: DragEvent) {
    const folder = folderOf(nodeAt(e.target));
    dropTo = undefined;
    const entries = dropEntries(e.dataTransfer); // before any await: the browser empties the drop afterwards
    if (entries.some((en) => en.isDirectory)) return void dropTree(walk(entries), folder);
    upload(e.dataTransfer?.files ?? null, folder);
  }
  // Folders go to the server as one zip, so they get the same limits and the same question about clashes
  async function dropTree(found: Promise<Dropped[]> | Dropped[], folder: string) {
    error = '';
    note = 'Reading the folder…';
    try {
      const items = await found;
      const loose = items.filter((i) => !i.path.includes('/'));
      const nested = items.filter((i) => i.path.includes('/'));
      if (!items.length) { note = ''; return void (error = 'That folder has no files to add'); }
      if (loose.length) await upload(loose.map((i) => i.file), folder);
      if (nested.length) {
        if (guest) { note = ''; return void (error = "Folders can't be added in the demo: log in to import them"); }
        await importZip(new File([await pack(nested)], nested[0].path.split('/')[0]), folder);
      } else note = '';
    } catch (e) {
      note = '';
      error = (e as Error).message;
    }
  }

  let picker: HTMLInputElement;
  let folderPicker: HTMLInputElement;
  let uploadFolder = '';
  let error = '';
  const textual = /\.(tex|bib|sty|cls|bst|ltx|dtx|typ|txt|md|markdown|csv|dat|tsv|json|ya?ml|tikz|pgf|toml|xml)$/i;

  // A .zip is unpacked into the folder (a clash asks first), everything else is added as a file
  let note = '';
  let conflict: { file: File; folder: string; names: string[] } | undefined;
  async function importZip(file: File, folder: string, onExisting?: 'skip' | 'replace') {
    if (guest) return void (error = `${file.name} can't be unpacked in the demo: log in to import zips`);
    note = `Unpacking ${file.name}…`;
    const q = new URLSearchParams();
    if (folder) q.set('folder', folder);
    if (onExisting) q.set('onExisting', onExisting);
    try {
      const r = await api<{ added: number; replaced: number; left: string[]; skipped: { path: string; reason: string }[] }>(
        `/projects/${projectId}/import${q.size ? `?${q}` : ''}`, { method: 'POST', body: file });
      const out = [...r.left.map((p) => `${p} (clashes with a file)`), ...r.skipped.map((s) => `${s.path} (${s.reason})`)];
      note = `${file.name}: ${r.added} added${r.replaced ? `, ${r.replaced} replaced` : ''}${out.length ? `. Left out: ${out.slice(0, 3).join(', ')}${out.length > 3 ? ', …' : ''}` : ''}`;
    } catch (e) {
      note = '';
      const err = e as Error & { status?: number; body?: { conflicts?: string[] } };
      if (err.status === 409 && err.body?.conflicts) conflict = { file, folder, names: err.body.conflicts };
      else error = err.message;
    }
  }
  function resolveConflict(mode?: 'skip' | 'replace') {
    const c = conflict;
    conflict = undefined;
    if (c && mode) importZip(c.file, c.folder, mode);
  }

  async function upload(list: Iterable<File> | null, folder: string) {
    error = '';
    note = '';
    const all = [...(list ?? [])];
    const zips = all.filter((f) => /\.zip$/i.test(f.name));
    for (const file of all.filter((f) => !zips.includes(f))) {
      const path = join(folder, file.name);
      if (isFolder(path)) { error = `There's already a folder called ${path}`; continue; }
      try {
        if (textual.test(file.name)) {
          files.set(path, new Y.Text(await file.text()));
        } else if (guest) {
          error = `${file.name} can't be added in the demo: log in to upload images and other files`;
        } else {
          const { blob, size } = await api<{ blob: string; size: number }>(`/projects/${projectId}/blobs`, { method: 'POST', body: file });
          files.set(path, { blob, size });
        }
      } catch (e) {
        const status = (e as { status?: number }).status;
        error = status === 413 ? `${file.name} is too big (20 MB at most)`
          : status === 403 || status === 507 ? `Couldn't upload ${file.name}: ${(e as Error).message}` : `Couldn't upload ${file.name}`;
        if (status === 403 || status === 507) break;
      }
    }
    for (const z of zips) await importZip(z, folder);
  }
  function pickFiles(folder: string) {
    uploadFolder = folder;
    picker.click();
  }
  function pickFolder(folder: string) {
    uploadFolder = folder;
    folderPicker.click();
  }

  let treeEl: HTMLElement;
  let menuOpen = false;
  let menuNode: Node | undefined;
  let x = 0;
  let y = 0;
  const all = (ns: Node[]): Node[] => ns.flatMap((n) => [n, ...all(n.nodes ?? [])]);
  const nodeOf = (path: string) => all(tree).find((n) => n.path === path && !n.folder);
  const nodeAt = (target: EventTarget | null) => {
    const row = (target as HTMLElement)?.closest('li')?.querySelector<HTMLElement>('[data-id]');
    return row ? all(tree).find((n) => n.id === row.dataset.id) : undefined;
  };
  function openMenu(e: MouseEvent, node: Node) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    menuNode = node;
    x = r.left;
    y = r.bottom;
    menuOpen = true;
  }
  const canBeMain = (n?: Node) => type !== 'markdown' && !!n && !n.folder && n.path.toLowerCase().endsWith(`.${mainExt}`);
</script>

{#if collapsed}
<section class="pane rail">
  <div class="rail-top">
    <Button kind="ghost" iconOnly icon={SidePanelClose} iconDescription="Show files" tooltipPosition="right" class="expand"
      on:click={onexpand} />
  </div>
  {#if !readonly}
  <Button kind="ghost" iconOnly icon={DocumentAdd} iconDescription="New file" tooltipPosition="right"
    on:click={() => { onexpand(); menuNode = undefined; startNew(); }} />
  <Button kind="ghost" iconOnly icon={FolderAdd} iconDescription="New folder" tooltipPosition="right"
    on:click={() => { onexpand(); menuNode = undefined; startFolder(); }} />
  <Button kind="ghost" iconOnly icon={Upload} iconDescription="Upload files" tooltipPosition="right"
    on:click={() => pickFiles(folderOf(nodeOf(current)))} />
  {/if}
  {#if onoutline}
  <div class="rail-bottom">
    <Button kind="ghost" iconOnly icon={ListBulleted} iconDescription="Outline" tooltipPosition="right" on:click={onoutline} />
  </div>
  {/if}
</section>
{:else}
<section class="pane">
  <div class="pane-bar">
    <span class="label">Files</span>
    <span class="fill"></span>
    {#if readonly}
      <span class="view-only">View only</span>
    {:else}
    <Button kind="ghost" size="field" iconOnly icon={DocumentAdd} iconDescription="New file" tooltipPosition="bottom"
      on:click={() => { menuNode = undefined; startNew(); }} />
    <Button kind="ghost" size="field" iconOnly icon={FolderAdd} iconDescription="New folder" tooltipPosition="bottom"
      on:click={() => { menuNode = undefined; startFolder(); }} />
    <Button kind="ghost" size="field" iconOnly icon={Upload} iconDescription="Upload files" tooltipPosition="bottom"
      on:click={() => pickFiles(folderOf(nodeOf(current)))} />
    {/if}
    <Button kind="ghost" size="field" iconOnly icon={SidePanelClose} iconDescription="Hide files" tooltipPosition="bottom" tooltipAlignment="end"
      on:click={oncollapse} />
  </div>

  <!-- svelte-ignore a11y-no-static-element-interactions -->
  <div
    class="body"
    class:drop-top={dropTo === ''}
    bind:this={treeEl}
    on:contextmenu={(e) => (menuNode = nodeAt(e.target))}
    on:dragover|preventDefault={(e) => !readonly && (dropTo = folderOf(nodeAt(e.target)))}
    on:dragleave={(e) => !treeEl.contains(e.relatedTarget as globalThis.Node) && (dropTo = undefined)}
    on:drop|preventDefault={(e) => !readonly && dropFiles(e)}
  >
    {#if error}
      <InlineNotification kind="error" lowContrast title="" subtitle={error} on:close={() => (error = '')} />
    {/if}
    {#if note}
      <InlineNotification kind="info" lowContrast title="" subtitle={note} on:close={() => (note = '')} />
    {/if}

    {#if editing?.kind === 'new' || editing?.kind === 'folder'}
      {@const folder = editing.kind === 'folder'}
      <div class="new">
        {#if editing.folder}<span class="in">{editing.folder}/</span>{/if}
        <input class="bx--text-input bx--text-input--sm" placeholder={folder ? 'folder name' : `name.${mainExt}`}
          aria-label={folder ? 'New folder name' : 'New file name'}
          bind:value={name} use:focus on:keydown={onKey} on:blur={onLeave} />
        {#if problem}<p class="problem">{problem}</p>{/if}
      </div>
    {/if}

    <TreeView
      labelText="Files"
      hideLabel
      nodes={tree}
      activeId={current}
      selectedIds={[current]}
      bind:expandedIds
      on:select={(e) => !e.detail.folder && onopen(e.detail.path)}
      let:node
    >
      <span class="node" data-id={node.id} class:drop={node.folder && dropTo === node.path} class:moving={dragged?.id === node.id}
        on:pointerdown={(e) => !readonly && pointerDown(e, node)}>
        {#if editing?.kind === 'rename' && editing.node.id === node.id}
          <input class="bx--text-input bx--text-input--sm" aria-label="New name" bind:value={name}
            use:focus on:keydown={onKey} on:blur={onLeave} on:click|stopPropagation />
        {:else}
          <span class="name">{node.text}</span>
          {#each present[node.path] ?? [] as color}<span class="dot" style:background={color}></span>{/each}
          {#if !node.folder && node.path === mainFile}<span class="main" title="The main file">main</span>{/if}
          {#if !readonly}
            <button class="more" aria-label="Actions for {node.text}" tabindex="-1"
              on:click|stopPropagation={(e) => openMenu(e, node)}><OverflowMenuVertical size={16} /></button>
          {/if}
        {/if}
      </span>
    </TreeView>
    {#if editing?.kind === 'rename' && problem}<p class="problem">{problem}</p>{/if}

    {#if !paths.length && !editing}
      <p class="empty">{readonly ? 'No files yet.' : 'No files yet. Start one, or drop files or a .zip here.'}</p>
    {/if}
  </div>
</section>
{/if}

<svelte:window on:pointermove={pointerMove} on:pointerup={pointerUp} on:pointercancel={endDrag}
  on:keydown={(e) => dragged && e.key === 'Escape' && endDrag()} on:blur={endDrag} />

{#if dragged}
  <div class="drag-card" style:transform="translate({card.x + 12}px, {card.y + 8}px)">
    <svelte:component this={dragged.icon} size={16} />{dragged.text}
  </div>
{/if}

<input type="file" multiple hidden bind:this={picker} on:change={() => { upload(picker.files, uploadFolder); picker.value = ''; }} />
<input type="file" hidden webkitdirectory bind:this={folderPicker} on:change={() => { dropTree(picked(folderPicker.files), uploadFolder); folderPicker.value = ''; }} />

<!-- Only with a target: without one, Carbon's ContextMenu takes over right-click on the whole page -->
{#if treeEl && !collapsed && !readonly}
<ContextMenu target={treeEl} bind:open={menuOpen} bind:x bind:y>
  {#if menuNode}
    <ContextMenuOption labelText="Rename" on:click={() => menuNode && startRename(menuNode)} />
    {#if canBeMain(menuNode) && menuNode.path !== mainFile}
      <ContextMenuOption labelText="Set as main file" on:click={() => menuNode && onmain(menuNode.path)} />
    {/if}
    <ContextMenuOption kind="danger" labelText="Delete" on:click={() => (deleting = menuNode)} />
    <ContextMenuDivider />
  {/if}
  <ContextMenuOption labelText="New file" on:click={() => startNew(folderOf(menuNode))} />
  <ContextMenuOption labelText="New folder" on:click={() => startFolder(folderOf(menuNode))} />
  <ContextMenuOption labelText="Upload files" on:click={() => pickFiles(folderOf(menuNode))} />
  <ContextMenuOption labelText="Upload folder" on:click={() => pickFolder(folderOf(menuNode))} />
</ContextMenu>
{/if}

{#if conflict}
  <Modal preventCloseOnClickOutside={false}
    open
    size="sm"
    modalHeading="{conflict.names.length} file{conflict.names.length === 1 ? ' already exists' : 's already exist'}"
    primaryButtonText="Replace"
    secondaryButtons={[{ text: 'Skip existing' }, { text: 'Cancel' }]}
    on:submit={() => resolveConflict('replace')}
    on:click:button--secondary={(e) => resolveConflict(e.detail.text === 'Skip existing' ? 'skip' : undefined)}
    on:close={() => resolveConflict()}
  >
    <p>{conflict.names.slice(0, 5).join(', ')}{conflict.names.length > 5 ? `, and ${conflict.names.length - 5} more` : ''}</p>
    <p class="clash-hint">Replacing changes them for everyone who has them open.</p>
  </Modal>
{/if}

{#if deleting}
  <Modal preventCloseOnClickOutside={false}
    open
    size="xs"
    danger
    modalHeading={`Delete "${deleting.text}"?`}
    primaryButtonText="Delete"
    secondaryButtonText="Cancel"
    selectorPrimaryFocus=".bx--btn--secondary"
    on:submit={remove}
    on:click:button--secondary={() => (deleting = undefined)}
    on:close={() => (deleting = undefined)}
  >
    <p>{deleting.folder ? 'The folder and everything in it will be gone.' : 'The file will be gone.'}</p>
  </Modal>
{/if}

<style>
  /* The tree and its bar on the page colour: one strip down from the header (.pane-bar: app.css) */
  .pane { height: 100%; display: flex; flex-direction: column; background: var(--cds-background); }
  .fill { flex: 1; }
  .rail { align-items: center; overflow: hidden; }
  .rail-bottom { margin-top: auto; border-top: 1px solid var(--divider); }
  .rail-top { flex: none; width: 100%; height: 48px; display: grid; place-items: center; border-bottom: 1px solid var(--divider); }
  .rail :global(.bx--btn--icon-only) { flex: none; width: 48px; height: 48px; min-height: 48px; padding: 0; justify-content: center; align-items: center; }
  .rail :global(.bx--btn__icon) { width: 18px; height: 18px; }
  .rail :global(.expand .bx--btn__icon) { transform: scaleX(-1); }

  /* Rows (Carbon's default size, 32px): secondary text, primary on hover; the open file on the
     selected colour with a bar of the text colour on its left, instead of Carbon's blue one */
  .body :global(.bx--tree-node__label) { color: var(--cds-text-secondary); }
  .body :global(.bx--tree-node__label:hover) { color: var(--cds-text-primary); }
  .body :global(.bx--tree-node--selected > .bx--tree-node__label) {
    background: var(--cds-layer-selected-01); color: var(--cds-text-primary);
    box-shadow: inset 3px 0 0 var(--cds-text-primary);
  }
  .body :global(.bx--tree-node--active > .bx--tree-node__label::before) { display: none; }
  .body { flex: 1; min-height: 0; overflow: auto; padding: 8px 0; }
  /* Where a drop would land: the folder's row, or the whole pane for the top level */
  .clash-hint { margin-top: 12px; color: var(--cds-text-secondary); font-size: 14px; }
  .body.drop-top { outline: 2px dashed var(--cds-focus); outline-offset: -4px; }
  .body :global(.bx--tree-node__label:has(.node.drop)) { outline: 2px dashed var(--cds-focus); outline-offset: -2px; }
  .node.moving { opacity: .4; }
  /* What follows the pointer while dragging a row (see pointerMove) */
  .drag-card {
    position: fixed; top: 0; left: 0; z-index: 9000; pointer-events: none; display: flex; align-items: center; gap: 8px;
    padding: 6px 12px; font: 14px/20px 'IBM Plex Sans', sans-serif; white-space: nowrap;
    background: var(--cds-layer-01); color: var(--cds-text-primary);
    border: 1px solid var(--cds-border-strong-01); border-left: 3px solid var(--cds-focus);
  }
  .drag-card :global(svg) { fill: currentColor; }
  :global(.dragging-file), :global(.dragging-file *) { cursor: grabbing !important; }

  .body :global(.bx--tree), .body :global(.bx--tree-node) { background-color: transparent; }
  .body :global(.bx--tree) { user-select: none; -webkit-user-select: none; }
  .node input { user-select: text; -webkit-user-select: text; }

  .node { display: flex; align-items: center; gap: 6px; min-width: 0; flex: 1; }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .view-only { flex: none; padding: 0 16px; font-size: 12px; color: var(--cds-text-helper); }
  .dot { flex: none; width: 6px; height: 6px; border-radius: 50%; }
  .main {
    flex: none; padding: 0 8px; border-radius: 12px; font-size: 12px; line-height: 16px;
    color: var(--cds-text-secondary); border: 1px solid var(--cds-border-strong-01);
  }
  /* ⋮ only shows on the row you're on */
  .more {
    all: unset; flex: none; margin-left: auto; display: grid; place-items: center; width: 24px; height: 24px;
    color: var(--cds-text-secondary); cursor: pointer; opacity: 0;
  }
  .more:hover { color: var(--cds-text-primary); background: var(--cds-layer-hover-01); }
  :global(.bx--tree-node__label:hover) .more, :global(.bx--tree-node--selected > .bx--tree-node__label) .more { opacity: 1; }
  /* Our row fills Carbon's label, so the ⋮ sits at the right edge */
  .body :global(.bx--tree-node__label__text) { flex: 1; min-width: 0; display: flex; }

  .new { padding: 0 12px 8px 16px; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
  .new input { flex: 1; min-width: 0; }
  .in { font-size: 12px; color: var(--cds-text-secondary); }
  .problem { width: 100%; padding: 4px 16px 0; font-size: 12px; color: var(--cds-text-error); }
  .new .problem { padding: 0; }
  .empty { padding: 8px 16px; font-size: 12px; color: var(--cds-text-helper); }
  .node input { height: 24px; }
</style>
