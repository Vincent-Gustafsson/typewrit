<script lang="ts">
  // /p/:id: files | editor | preview. The files are the project's Yjs document, owned by the server (Hocuspocus over /collab).
  import { onDestroy, tick } from 'svelte';
  import { goto } from '$app/navigation';
  import { Splitter, Button, InlineLoading, InlineNotification, Link, HeaderGlobalAction, UserAvatarGroup, UserAvatar, Modal, TextInput } from 'carbon-components-svelte';
  import { page } from '$app/state';
  import Share from 'carbon-icons-svelte/lib/Share.svelte';
  import Loading from './Loading.svelte';
  import { opening } from '../lib/session';
  import { isExternal, resolvePath } from '../lib/markdown';
  import DocumentDownload from 'carbon-icons-svelte/lib/DocumentDownload.svelte';
  import ShareDialog from './ShareDialog.svelte';
  import { reportError } from '../lib/report';
  import { colorOf, hexOf, initialsOf, type Presence } from '../lib/people';
  import { downloadZip } from '../lib/download';
  import { downloadTexts } from '../lib/zip';
  import { ContextMenu, ContextMenuOption, ContextMenuDivider, ContextMenuRadioGroup } from 'carbon-components-svelte';
  import ArrowLeft from 'carbon-icons-svelte/lib/ArrowLeft.svelte';
  import ArrowsHorizontal from 'carbon-icons-svelte/lib/ArrowsHorizontal.svelte';
  import Settings from 'carbon-icons-svelte/lib/Settings.svelte';
  import SpellCheck from 'carbon-icons-svelte/lib/SpellCheck.svelte';
  import TrashCan from 'carbon-icons-svelte/lib/TrashCan.svelte';
  import Renew from 'carbon-icons-svelte/lib/Renew.svelte';
  import Download from 'carbon-icons-svelte/lib/Download.svelte';
  import Reset from 'carbon-icons-svelte/lib/Reset.svelte';
  import OverflowMenuHorizontal from 'carbon-icons-svelte/lib/OverflowMenuHorizontal.svelte';
  import Printer from 'carbon-icons-svelte/lib/Printer.svelte';
  import Close from 'carbon-icons-svelte/lib/Close.svelte';
  import Copy from 'carbon-icons-svelte/lib/Copy.svelte';
  import Checkmark from 'carbon-icons-svelte/lib/Checkmark.svelte';
  import ZoomIn from 'carbon-icons-svelte/lib/ZoomIn.svelte';
  import ZoomOut from 'carbon-icons-svelte/lib/ZoomOut.svelte';
  import FitToWidth from 'carbon-icons-svelte/lib/FitToWidth.svelte';
  import Contrast from 'carbon-icons-svelte/lib/Contrast.svelte';
  import PdfView from './PdfView.svelte';
  import MarkdownView from './MarkdownView.svelte';
  import { Typst, formatDiagnostic, type TypstFiles } from '../lib/typst';
  import { parseLog, type LatexError } from '../lib/latex-log';
  import { HocuspocusProvider, WebSocketStatus } from '@hocuspocus/provider';
  import * as Y from 'yjs';
  import Editor from './Editor.svelte';
  import { spellLanguages, spellLocale, type SpellLocale } from '../lib/spell';
  import { documentLocale } from '../lib/spell-mask';
  import FileTree from './FileTree.svelte';
  import FilePreview from './FilePreview.svelte';
  import QuickOpen from './QuickOpen.svelte';
  import EditorToolbar from './EditorToolbar.svelte';
  import SymbolPalette from './SymbolPalette.svelte';
  import Tips, { type Tip } from './Tips.svelte';
  import { kits, languageOf } from '../lib/kits';
  import Outline from './Outline.svelte';
  import CommentMargin from './CommentMargin.svelte';
  import ResolvedComments from './ResolvedComments.svelte';
  import CheckmarkOutline from 'carbon-icons-svelte/lib/CheckmarkOutline.svelte';
  import AddComment from 'carbon-icons-svelte/lib/AddComment.svelte';
  import { readComments, addComment, addReply, setResolved, deleteComment, moveComment, pin, placeOf, DRAFT, type CommentItem } from '../lib/comments';
  import { editorSettings, fontSizes } from '../lib/editor-settings';
  import { api, apiBytes, json, type Member, type Project, type ProjectType } from '../lib/api';
  import { demoMain, demoProject, demoText, demoTypes } from '../lib/demo';

  export let id: string;
  export let theme: string;
  export let user: { id: string; name: string };
  export let onproject: (p: Project | undefined) => void = () => {};
  export let showTips = false; // the first time someone opens the editor
  export let ontipsdone: () => void = () => {};
  // The guest demo (/try): the document lives in this tab only, no server project, collaboration or uploads
  export let guest: ProjectType | undefined = undefined;
  export let ontype: (t: ProjectType) => void = () => {};
  export let ondirty: () => void = () => {};
  export let locked = false; // the demo's limits are used up: read-only
  export let onlogin: () => void = () => {};
  export let oncompile: () => void = () => {}; // one LaTeX compile of the demo is done
  /** The demo's text files, to carry over at login or download */
  export function snapshot() {
    const texts: Record<string, string> = {};
    for (const [path, e] of files?.entries() ?? []) if (e instanceof Y.Text) texts[path] = e.toString();
    return { type: guest!, files: texts };
  }

  let project: Project | undefined = guest ? demoProject(guest) : undefined;
  let notFound = false;
  // A project made from a template link opens asking for its own name first
  let namePrompt = !guest && page.url.searchParams.has('name');
  let newName = '';
  let nameError = '';
  let naming = false;
  async function nameProject() {
    const name = newName.trim();
    if (!name || naming) return;
    naming = true;
    nameError = '';
    try {
      await api(`/projects/${id}`, json('PATCH', { name }));
      loadProject();
      namePrompt = false;
      goto(page.url.pathname, { replaceState: true });
    } catch (e) {
      nameError = (e as Error).message;
      naming = false;
    }
  }
  // Changed your mind: the copy is deleted again. Only offered while the project is new, so a hand-typed ?name can't delete an old one.
  async function discardCopy() {
    if (naming) return;
    naming = true;
    try {
      await api(`/projects/${id}`, { method: 'DELETE' });
      goto('/', { replaceState: true });
    } catch (e) {
      nameError = (e as Error).message;
      naming = false;
    }
  }
  function loadProject() {
    if (guest) return;
    api<Project>(`/projects/${id}`)
      .then((p) => {
        project = p;
        onproject(p);
        document.title = `${p.name} · typewrit`;
      })
      .catch(() => (notFound = true));
  }
  if (guest) {
    onproject(project);
    document.title = 'Try the editor · typewrit';
  } else loadProject();
  onDestroy(() => {
    onproject(undefined);
    document.title = 'typewrit · Writing reports can be fun';
  });

  let status: WebSocketStatus = guest ? WebSocketStatus.Connected : WebSocketStatus.Connecting;
  let synced = !!guest;
  // A guest has no server: the same shape as the provider, over a plain Yjs document
  const provider = guest
    ? seedGuest(guest)
    : new HocuspocusProvider({
        url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/collab`,
        name: id,
        onStatus: (e) => (status = e.status),
        onSynced: () => (synced = true),
        onAuthenticationFailed: () => (notFound = true),
        onStateless: ({ payload }) => onMessage(JSON.parse(payload)),
      });
  function seedGuest(type: ProjectType) {
    const document = new Y.Doc();
    const map = document.getMap('files');
    map.set(demoMain[type], new Y.Text(demoText[type]));
    let dirty = false;
    map.observeDeep(() => {
      if (!dirty) ondirty();
      dirty = true;
    });
    return {
      document, awareness: null, destroy() {}, setAwarenessField() {}, sendStateless() {},
    } as unknown as HocuspocusProvider;
  }
  onDestroy(() => provider.destroy());

  // Comments: their own Yjs document, so viewers can write to it (no comments in the demo: it has no server)
  const commentsProvider = guest ? undefined : new HocuspocusProvider({ url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/collab`, name: `${id}:comments` });
  onDestroy(() => commentsProvider?.destroy());
  let commentList: CommentItem[] = [];
  if (commentsProvider) {
    const readAll = () => (commentList = readComments(commentsProvider.document));
    commentsProvider.document.getMap('comments').observeDeep(readAll);
    readAll();
  }
  let draft: CommentItem | undefined;
  let marks: Record<string, number> = {};
  let selectedComment: string | undefined;
  $: allComments = draft ? [...commentList, draft] : commentList;
  $: shownComments = $editorSettings.comments ? allComments.filter((c) => !c.resolved) : [];
  $: resolvedList = commentList.filter((c) => c.resolved);
  let resolvedOpen = false;
  // The preview bar's tools: what doesn't fit moves, from the right, into "…" (as in the editor's toolbar)
  let toolsW = 0;
  let toolsMore: HTMLButtonElement | HTMLAnchorElement | null = null;
  let toolsMoreOpen = false;
  let toolsMoreX = 0;
  let toolsMoreY = 0;
  function openToolsMore() {
    const r = toolsMore!.getBoundingClientRect();
    toolsMoreX = r.right - 208;
    toolsMoreY = r.bottom;
    toolsMoreOpen = true;
    tick().then(() => {
      const w = Array.from(document.querySelectorAll<HTMLElement>('.bx--menu--open')).pop()?.offsetWidth;
      if (w) toolsMoreX = r.right - w;
    });
  }
  function downloadPdfNow() {
    const a = document.createElement('a');
    a.href = pdfUrl;
    a.download = project ? pdfName(project) : 'report.pdf';
    a.click();
  }
  $: allTools = [
    ...(hasPages ? [
      { id: 'out', w: 40, label: 'Zoom out', icon: ZoomOut, run: () => viewer.zoomBy(1 / 1.2) },
      { id: 'pct', w: 52, label: `Actual size (${Math.round(zoom * 100)}%)`, icon: undefined, run: () => viewer.actualSize() },
      { id: 'in', w: 40, label: 'Zoom in', icon: ZoomIn, run: () => viewer.zoomBy(1.2) },
      { id: 'fit', w: 40, label: 'Fit width', icon: FitToWidth, on: fit, run: () => viewer.fitWidth() },
      { id: 'inv', w: 40, label: inverted ? 'Normal colours' : 'Invert colours', icon: Contrast, on: inverted, run: toggleInvert },
    ] : []),
    { id: 'dl', w: hasPages ? 49 : 40, label: 'Download PDF', icon: Download, disabled: !pdfUrl, run: downloadPdfNow },
    { id: 'print', w: 40, label: 'Print PDF (Ctrl+P)', icon: Printer, disabled: !pdfUrl, run: printPdf },
  ];
  // Only in the "…" menu: LaTeX builds keep their aux files between compiles, and a broken one can fail every compile
  $: menuOnly = latex && !viewOnly && !guest
    ? [{ id: 'clean', w: 0, label: 'Clear cache and recompile', icon: Reset, disabled: !files || compiling, run: cleanRecompile }]
    : [];
  function cleanRecompile() {
    provider.sendStateless(JSON.stringify({ type: 'clean' }));
  }
  $: shownCount = (() => {
    if (!toolsW) return allTools.length;
    for (let n = allTools.length; n > 0; n--) {
      const used = allTools.slice(0, n).reduce((a, t) => a + t.w, 0) + (n < allTools.length || menuOnly.length ? 40 : 0);
      if (used <= toolsW) return n;
    }
    return 0;
  })();
  $: shownTools = allTools.slice(0, shownCount);
  $: hiddenTools = [...allTools.slice(shownCount), ...menuOnly];
  let menuOpen = false;
  let commentButton: HTMLButtonElement | HTMLAnchorElement | null = null;
  let menuX = 0;
  let menuY = 0;
  function openCommentMenu() {
    resolvedOpen = false;
    const r = commentButton!.getBoundingClientRect();
    menuX = r.right - 208;
    menuY = r.bottom;
    menuOpen = true;
    // the menu grows with its labels: line its right edge up with the button's
    tick().then(() => {
      const w = Array.from(document.querySelectorAll<HTMLElement>('.bx--menu--open')).pop()?.offsetWidth;
      if (w) menuX = r.right - w;
    });
  }
  let lostComments: string[] = []; // comments whose text has been deleted
  $: if (!resolvedList.length) resolvedOpen = false;
  $: marginItems = shownComments.filter((c) => c.file === current);
  $: current, (draft = undefined);
  function startComment() {
    const sel = editor?.selection();
    if (!sel || !text || !commentsProvider) return;
    $editorSettings.comments = true;
    draft = { id: DRAFT, file: current, ...pin(text, sel.from, sel.to), quote: sel.quote, authorId: user.id, authorName: user.name, at: Date.now(), text: '', resolved: false, replies: [] };
    selectedComment = DRAFT;
  }
  function submitComment(t: string) {
    if (!draft || !commentsProvider) return;
    const { file, from, to, quote } = draft;
    selectedComment = addComment(commentsProvider.document, { file, from, to, quote, authorId: user.id, authorName: user.name, text: t });
    draft = undefined;
  }
  function replyTo(id: string, t: string) {
    if (commentsProvider) addReply(commentsProvider.document, id, { authorId: user.id, authorName: user.name, text: t });
  }
  function resolveComment(id: string, resolved: boolean) {
    if (!commentsProvider) return;
    setResolved(commentsProvider.document, id, resolved);
    if (resolved) selectedComment = undefined;
  }
  function removeComment(id: string) {
    if (commentsProvider) deleteComment(commentsProvider.document, id);
    selectedComment = undefined;
  }
  // Bringing a thread back: its card returns to the margin, in its file, selected
  async function reopenComment(id: string) {
    const c = commentList.find((x) => x.id === id);
    if (!c || !commentsProvider) return;
    $editorSettings.comments = true;
    setResolved(commentsProvider.document, id, false);
    resolvedOpen = false;
    if (c.file !== current) openFile(c.file);
    selectedComment = id;
    await tick();
    setTimeout(() => editor?.revealComment(id), 150);
  }
  let rowWidth = 0;
  $: narrow = rowWidth > 0 && rowWidth < 600; // no room for a column beside the text: the selected card floats instead
  function selectComment(id: string) {
    selectedComment = id;
    editor?.revealComment(id);
  }
  // Who's here (Hocuspocus awareness): name, colour and open file
  provider.setAwarenessField('user', { id: user.id, name: user.name, color: hexOf(user.id) });
  $: provider.setAwarenessField('file', current);
  let others: (Presence & { client: number })[] = []; // other browsers in the project, not this one
  // A browser tab in the background updates its awareness only about once a minute, so everyone else's awareness drops it after
  // 30 s and it flaps in and out. Someone dropped that way (origin 'timeout', not a real leave) stays listed for a few minutes.
  type Seen = Presence & { client: number };
  const known = new Map<number, Seen>();
  const lingering = new Map<number, { who: Seen; until: number }>();
  const LINGER = 5 * 60_000;
  let lingerTimer: ReturnType<typeof setTimeout> | undefined;
  function refreshOthers() {
    const now = Date.now();
    for (const [c, l] of lingering) if (l.until <= now) lingering.delete(c);
    others = [...known.values(), ...[...lingering.values()].map((l) => l.who)];
    clearTimeout(lingerTimer);
    if (lingering.size) lingerTimer = setTimeout(refreshOthers, Math.min(...[...lingering.values()].map((l) => l.until)) - now + 50);
  }
  provider.awareness?.on('change', ({ removed }: { removed: number[] }, origin: unknown) => {
    for (const c of removed) {
      const who = known.get(c);
      if (who && origin === 'timeout') lingering.set(c, { who, until: Date.now() + LINGER });
    }
    known.clear();
    for (const [client, s] of provider.awareness!.getStates())
      if (client !== provider.document.clientID && s.user) {
        known.set(client, { client, ...s.user, file: s.file });
        lingering.delete(client);
      }
    for (const c of removed) if (origin !== 'timeout') lingering.delete(c);
    refreshOthers();
  });
  onDestroy(() => clearTimeout(lingerTimer));
  $: online = new Set([user.id, ...others.map((o) => o.id)]);
  // One avatar per person, even with two tabs open
  // Colours follow our theme, whatever theme the other person's browser has
  $: coloured = others.map((o) => ({ ...o, color: hexOf(o.id, theme === 'g100') }));
  $: people = [...new Map(coloured.filter((o) => o.id !== user.id).map((o) => [o.id, o])).values()];
  // Dots in the file tree: who has which file open
  $: present = coloured.reduce<Record<string, string[]>>((m, o) => {
    if (o.file) (m[o.file] ??= []).includes(o.color) || m[o.file].push(o.color);
    return m;
  }, {});
  // Their cursors and selections in the editor: y-monaco draws them with a class per client
  const clean = (s: string) => s.replace(/[<>"\\\n]/g, '');
  $: cursorCss = coloured
    .map(({ client, name, color }) => `
      .yRemoteSelection-${client} { background-color: ${color}40; }
      .yRemoteSelectionHead-${client} { position: absolute; height: 100%; box-sizing: border-box; border-left: 2px solid ${color}; }
      .yRemoteSelectionHead-${client}::after { content: "${clean(name)}"; background: ${color}; }`)
    .join('');

  let shareOpen = false;
  let share: ShareDialog;
  // Viewers can ask for edit access; the owner sees how many are waiting as a badge on Share
  let requested = false;
  let requests = 0;
  $: if (project?.role !== 'viewer') requested = false;
  const requestEdit = () => api(`/projects/${id}/request-edit`, { method: 'POST' }).then(() => (requested = true)).catch(() => {});
  // The owner counts everyone's requests; a viewer's own request is what the button remembers (the server only shows each person their own)
  async function loadRequests() {
    const members = await api<Member[]>(`/projects/${id}/members`).catch(() => []);
    requests = members.filter((m) => m.editRequested).length;
    if (project?.role === 'viewer') requested = members.some((m) => m.id === user.id && m.editRequested);
  }
  $: if ((project?.role === 'owner' || project?.role === 'viewer') && !guest) loadRequests();
  $: viewOnly = project?.role === 'viewer' || (!!guest && locked);

  // Moves an element into the app header's slot for page tools (App.svelte), and out again
  function toHeader(node: HTMLElement) {
    document.getElementById('header-tools')?.append(node);
    return { destroy: () => node.remove() };
  }

  // LaTeX compiles on the server, which reports start and finish; then the PDF is fetched
  let pdfData: Uint8Array | undefined; // the latest good PDF
  let pdfUrl = ''; // the same as a blob URL, for Download and Print
  let errors: LatexError[] = [];
  let log = '';
  let compiling = false;
  let shown = 0; // version of the build on screen; messages can overtake the PDF fetch
  let started = 0; // when the running compile started, for "Compiled · 1.4 s"
  let took = 0;
  let errorClosed = false;

  type Message = { type: 'project' | 'members' | 'removed' } | { type: 'compiling' } | { type: 'compiled'; version: number; ok: boolean; log?: string; warnings?: string };
  async function onMessage(msg: Message) {
    if (msg.type === 'project') return loadProject();
    if (msg.type === 'members') {
      if (project?.role === 'owner' || project?.role === 'viewer') loadRequests();
      return void (shareOpen && share?.refresh());
    }
    if (msg.type === 'removed') { // the owner took us off the project
      provider.destroy();
      return void (notFound = true);
    }
    if (msg.type === 'compiling') {
      started = performance.now();
      return void (compiling = true);
    }
    if (msg.type !== 'compiled' || msg.version <= shown) return;
    compiling = false;
    took = started ? (performance.now() - started) / 1000 : 0;
    started = 0;
    if (!msg.ok) {
      shown = msg.version;
      errorClosed = false;
      log = msg.log ?? '';
      warned = false;
      errors = parseLog(log);
      // Just opened the project? The last good PDF is still on the server.
      if (!pdfData) showPdf(await apiBytes(`/projects/${id}/pdf`).catch(() => undefined));
      return;
    }
    const bytes = await apiBytes(`/projects/${id}/pdf`).catch(() => undefined);
    if (!bytes || msg.version <= shown) return;
    shown = msg.version;
    showPdf(bytes);
    errors = [];
    log = msg.warnings ?? '';
    warned = !!msg.warnings;
  }
  function showPdf(bytes: Uint8Array | undefined) {
    if (!bytes) return;
    if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    pdfUrl = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
    pdfData = bytes;
  }
  onDestroy(() => pdfUrl && URL.revokeObjectURL(pdfUrl));

  const recompile = () => (guest ? guestCompile() : provider.sendStateless(JSON.stringify({ type: 'compile' })));

  // The demo's LaTeX: only main.tex goes to the server (and nothing is kept there). It compiles when the demo opens and on Recompile /
  // Ctrl+S, not after every edit: a guest has few compiles.
  let stale = false; // edited since the last compile
  let guestStarted = false;
  async function guestCompile() {
    const main = files?.get(project?.mainFile ?? '');
    if (compiling || locked || !(main instanceof Y.Text)) return;
    compiling = true;
    started = performance.now();
    stale = false;
    try {
      const res = await fetch('/api/demo/compile', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: main.toString() });
      took = (performance.now() - started) / 1000;
      shown++;
      errorClosed = false;
      if (res.ok) {
        showPdf(new Uint8Array(await res.arrayBuffer()));
        errors = [];
        log = '';
      } else {
        const body = (await res.json().catch(() => ({}))) as { log?: string; error?: string };
        log = body.log ?? body.error ?? 'The demo could not compile this.';
        errors = body.log ? parseLog(log) : [];
        if (!errors.length) errors = [{ msg: body.error ?? log.slice(0, 200), file: '' }];
      }
    } catch {
      shown++;
      log = 'Could not reach the server.';
      errors = [{ msg: log, file: '' }];
    } finally {
      compiling = false;
      oncompile();
    }
  }
  $: if (guest === 'latex' && files && !guestStarted) {
    guestStarted = true;
    files.observeDeep(() => (stale = true));
    guestCompile();
  }
  // Errors belong to the file the log names; the old "! message" form names none: the main file
  const fileOf = (e: LatexError) => e.file ?? project?.mainFile ?? undefined;
  $: fileErrors = errors.filter((e) => fileOf(e) === current);
  function where(e: LatexError) {
    const at = e.line ? `line ${e.line}` : e.line === null ? 'end of file' : '';
    return [fileOf(e), at].filter(Boolean).join(', ');
  }
  // Double click on the PDF: the file and line TeX wrote there
  async function showSource(page: number, x: number, y: number) {
    const at = await api<{ file: string; line: number }>(`/projects/${id}/source?page=${page}&x=${x.toFixed(2)}&y=${y.toFixed(2)}`).catch(() => null);
    if (!at) return;
    if (at.file !== current && files?.has(at.file)) {
      openFile(at.file);
      await tick();
      await new Promise(requestAnimationFrame);
    }
    editor?.jump(at.line);
  }

  async function goTo(e: LatexError) {
    const file = fileOf(e);
    if (file && file !== current && files?.has(file)) {
      openFile(file);
      await tick();
      await new Promise(requestAnimationFrame);
    }
    editor?.jump(e.line);
  }

  let logOpen = false;
  let warned = false; // compiled, but a helper tool (BibTeX…) said something: `log` holds it
  let logBox: HTMLDivElement;
  $: if (!errors.length && !warned) logOpen = false;
  const isErrorLine = (l: string) => /^(\.\/.+?:\d+: |! )|: error: /.test(l);
  let copied = false;
  async function copyLog() {
    try {
      await navigator.clipboard.writeText(log);
      copied = true;
      setTimeout(() => (copied = false), 1500);
    } catch {}
  }
  async function toggleLog() {
    logOpen = !logOpen;
    if (!logOpen) return;
    await tick();
    logBox?.querySelector('.hit')?.scrollIntoView({ block: 'center' });
  }

  // Typst compiles in a Web Worker, debounced
  let engine: Typst | undefined;
  let typstBusy = false;
  let typstAgain = false;
  let typstTimer: ReturnType<typeof setTimeout> | undefined;
  $: if (typst && files && !engine) {
    engine = new Typst(id, !!guest);
    files.observeDeep(() => {
      clearTimeout(typstTimer);
      typstTimer = setTimeout(typstCompile, 300);
    });
    typstCompile();
  }
  onDestroy(() => { clearTimeout(typstTimer); engine?.destroy(); });

  function typstFiles(): TypstFiles {
    const texts: Record<string, string> = {};
    const blobs: Record<string, string> = {};
    for (const [path, e] of files!.entries()) {
      if (e instanceof Y.Text) texts[path] = e.toString();
      else blobs[path] = (e as { blob: string }).blob;
    }
    return { main: project!.mainFile!, texts, blobs };
  }
  async function typstCompile() {
    if (!engine || !files || !project) return;
    if (typstBusy) return void (typstAgain = true);
    typstBusy = true;
    const r = await engine.compile(typstFiles());
    typstBusy = false;
    shown++;
    took = r.ms / 1000;
    if (r.failure) {
      reportError(new Error(r.failure), 'typst start');
      errors = [{ msg: 'Typst could not start', file: '' }];
      log = r.failure;
    } else {
      errors = r.diagnostics.filter((d) => d.error).map((d) => ({ msg: d.msg, file: d.file ?? d.where, line: d.line, col: d.col, endLine: d.endLine, endCol: d.endCol }));
      log = r.diagnostics.map(formatDiagnostic).join('\n');
      if (r.pdf) {
        showPdf(r.pdf);
        queueThumbnail(r.pdf);
      }
    }
    if (typstAgain) {
      typstAgain = false;
      typstCompile();
    }
  }
  // The project's thumbnail (shared by everyone): sent after the first render if there is none yet, then a while after edits stop
  let thumbSource: Uint8Array | undefined;
  let thumbTimer: ReturnType<typeof setTimeout> | undefined;
  let renders = 0;
  function queueThumbnail(source: Uint8Array) {
    if (viewOnly || !project || guest) return;
    const first = ++renders === 1;
    if (first && project.thumbAt) return;
    thumbSource = source;
    clearTimeout(thumbTimer);
    thumbTimer = setTimeout(sendThumbnail, first ? 1500 : 5000);
  }
  async function sendThumbnail(now = false) {
    clearTimeout(thumbTimer);
    const source = thumbSource;
    thumbSource = undefined;
    if (!source) return;
    try {
      const png = await (await import('../lib/thumbnail')).pageOnePng(source);
      if (png) await api(`/projects/${id}/thumbnail${now === true ? '?now=1' : ''}`, { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: png });
    } catch { /* the card keeps its last thumbnail */ }
  }
  onDestroy(() => void sendThumbnail());
  // A template is about to copy the project's picture: send the latest one now, whatever the waits
  async function sendPictures() {
    await sendThumbnail(true);
    await sendExcerpt(true);
  }

  // Markdown: the start of the first .md file, drawn as the thumbnail
  let excerptTimer: ReturnType<typeof setTimeout> | undefined;
  let excerptSent: string | null | undefined;
  let excerptWatching = false;
  function mdExcerpt() {
    const path = [...files!.keys()].sort().find((p) => languageOf(p) === 'markdown');
    const e = path ? files!.get(path) : undefined;
    if (!path || !(e instanceof Y.Text)) return '';
    // Images of the project become blob:<hash>, which the home page can fetch without knowing the files
    return e.toString().trim().slice(0, 600).replace(/(!\[[^\]]*\]\()([^)\s]+)/g, (m, start, src) => {
      const f = isExternal(src) ? undefined : files!.get(resolvePath(path, src));
      return f && !(f instanceof Y.Text) ? `${start}blob:${(f as { blob: string }).blob}` : m;
    });
  }
  async function sendExcerpt(now = false) {
    clearTimeout(excerptTimer);
    if (!files || viewOnly || !project || guest) return;
    const text = mdExcerpt();
    if (text === (excerptSent ?? '')) return;
    excerptSent = text;
    try { await api(`/projects/${id}/excerpt${now === true ? '?now=1' : ''}`, json('PUT', { text })); } catch { /* the card keeps the last one */ }
  }
  $: if (markdown && files && project && !viewOnly && !guest && !excerptWatching) {
    excerptWatching = true;
    excerptSent = project.excerpt;
    excerptTimer = setTimeout(sendExcerpt, 1500);
    files.observeDeep(() => {
      clearTimeout(excerptTimer);
      excerptTimer = setTimeout(sendExcerpt, 5000);
    });
  }
  onDestroy(() => void sendExcerpt());

  // Markdown preview: the open .md file, else the last one shown, else the first
  let edits = 0; // bumped on every change inside the files, for the preview
  let editorTop = 1;
  let cursorLine = 1;
  $: current, (cursorLine = 1);
  let following = false;
  $: if (markdown && files && !following) {
    following = true;
    files.observeDeep(() => edits++);
  }
  let lastMd = '';
  $: if (languageOf(current) === 'markdown') lastMd = current;
  $: mdPath = languageOf(current) === 'markdown'
    ? current
    : files && changes >= 0 && files.has(lastMd) ? lastMd : ([...paths].sort().find((p) => languageOf(p) === 'markdown') ?? '');
  $: mdEntry = files && edits >= 0 && changes >= 0 ? files.get(mdPath) : undefined;
  $: mdSource = mdEntry instanceof Y.Text ? mdEntry.toString() : '';
  async function jumpTo(line: number) {
    if (current !== mdPath) {
      openFile(mdPath);
      await tick();
      await new Promise(requestAnimationFrame);
    }
    editor?.jump(line);
  }

  let viewer: { zoomBy(f: number): void; actualSize(): void; fitWidth(): void };
  let zoom = 1;
  let fit = true;
  let pages = 0;

  // Ctrl+P / the printer button: the browser's own PDF viewer prints it from a hidden frame
  let printFrame: HTMLIFrameElement | undefined;
  function printPdf() {
    if (!pdfUrl) return;
    printFrame?.remove();
    const f = (printFrame = document.createElement('iframe'));
    f.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
    f.onload = () => f.contentWindow?.print();
    f.src = pdfUrl;
    document.body.append(f);
  }
  onDestroy(() => printFrame?.remove());
  const pdfName = (p: Project) => `${p.name.replace(/[\\/:*?"<>|]+/g, '-')}.pdf`;

  // The files and the open one (remembered per project)
  let files: Y.Map<unknown> | undefined;
  let dictionary: Y.Map<unknown> | undefined; // the project's own words for the spell checker (word -> true)
  // The language it checks, one per project, so everyone sees the same underlines: what someone picked (`language` in the
  // Y.Map "spelling"), else what the main file says it is written in (babel, Typst's lang), else US English
  let spelling: Y.Map<unknown> | undefined;
  let chosenLanguage: SpellLocale | undefined;
  let documentLanguage: SpellLocale | undefined;
  $: spellLanguage = chosenLanguage ?? documentLanguage ?? spellLanguages[0].id;
  $: mainPath = project?.mainFile ?? 'main.md';
  $: watchMain(files && changes >= 0 ? files.get(mainPath) : undefined);
  let watched: Y.Text | undefined;
  const guessLanguage = () => (documentLanguage = watched && documentLocale(languageOf(mainPath), watched.toString()));
  function watchMain(main: unknown) {
    const next = main instanceof Y.Text ? main : undefined;
    if (next === watched) return;
    watched?.unobserve(guessLanguage);
    watched = next;
    watched?.observe(guessLanguage);
    guessLanguage();
  }
  let dictionaryWords: string[] = []; // the same words, sorted, for the list where they can be removed
  let dictionaryOpen = false;
  let changes = 0; // bumped on every change to the map, so the lines below re-run
  let current = '';
  $: if (synced && project && !files) {
    files = provider.document.getMap('files');
    const own = (dictionary = provider.document.getMap('dictionary'));
    const readWords = () => (dictionaryWords = [...own.keys()].sort((a, b) => a.localeCompare(b)));
    own.observe(readWords);
    readWords();
    const shared = (spelling = provider.document.getMap('spelling'));
    shared.observe(() => (chosenLanguage = spellLocale(shared.get('language'))));
    chosenLanguage = spellLocale(shared.get('language'));
    files.observe(() => changes++);
    const last = localStorage.getItem(`typewrit-open:${id}`);
    current = last && files.has(last) ? last : (project.mainFile ?? [...files.keys()].sort()[0] ?? '');
  }
  $: entry = files && changes >= 0 ? files.get(current) : undefined;
  $: text = entry instanceof Y.Text ? entry : undefined;
  $: upload = entry && !(entry instanceof Y.Text) ? (entry as { blob: string; size: number }) : undefined;
  // The open file was deleted, here or by someone else
  $: if (files && changes >= 0 && current && !files.has(current)) {
    const main = project?.mainFile;
    const next = main && files.has(main) ? main : [...files.keys()].sort()[0];
    if (next) current = next;
  }

  function openFile(path: string) {
    current = path;
    localStorage.setItem(`typewrit-open:${id}`, path);
  }
  // Comments follow their text when a file is renamed or moved, and go when it is deleted
  let movingComments = new Map<string, [number, number]>();
  function movingFiles(moves: string[][]) {
    movingComments = new Map();
    for (const [a] of moves) {
      const t = files?.get(a);
      if (t instanceof Y.Text) for (const c of commentList) if (c.file === a) { const at = placeOf(c, t); if (at) movingComments.set(c.id, at); }
    }
  }
  function filesDeleted(paths: string[]) {
    if (commentsProvider) for (const c of commentList) if (paths.includes(c.file)) deleteComment(commentsProvider.document, c.id);
  }
  function renamed(from: string, to: string) {
    const t = files?.get(to);
    if (commentsProvider && t instanceof Y.Text)
      for (const c of commentList) if (c.file === from) { const at = movingComments.get(c.id); moveComment(commentsProvider.document, c.id, to, at && pin(t, at[0], at[1])); }
    if (current === from) openFile(to);
    if (project?.mainFile === from) setMain(to);
  }
  async function setMain(path: string) {
    project = guest ? { ...project!, mainFile: path } : await api<Project>(`/projects/${id}`, json('PATCH', { mainFile: path }));
    if (project.type === 'latex') recompile();
    if (project.type === 'typst') typstCompile();
  }

  let editor: Editor;

  // Clicking someone's avatar: their file (if it isn't the open one) and the view on their cursor
  async function goToPerson(p: { client: number; file?: string }) {
    if (!p.file || !files?.has(p.file)) return;
    if (p.file !== current) {
      openFile(p.file);
      await tick();
    }
    editor?.reveal(p.client);
  }

  // Once files and the editor are there; not for viewers, who have no toolbar or tree menu
  let tipsOpen = false;
  let tipsStarted = false;
  $: if (showTips && files && editor && project && !viewOnly && !tipsStarted && !namePrompt) {
    tipsStarted = true;
    setTimeout(() => (tipsOpen = true), 800);
  }
  $: tips = project ? tipsFor(project) : [];
  function tipsFor(p: Project): Tip[] {
    const preview = {
      latex: 'The PDF follows as you type, compiled on our server. Ctrl+S recompiles; double-click the page to jump to its source; the toolbar downloads or prints the PDF.',
      typst: 'The document follows as you type, compiled right in your browser. The toolbar downloads or prints the PDF.',
      markdown: 'The page follows as you type. Click a paragraph to jump to its line in the editor.',
    }[p.type];
    return [
      { target: () => document.querySelector('.shell .files'), title: 'Your files',
        text: p.type === 'markdown'
          ? 'Everything in this project lives here. Add files and folders, and drag images in to upload them.'
          : 'Everything in this project lives here. Add files and folders, drag images in to upload them, and pick the main file in a file\'s menu.' },
      { target: () => document.querySelector('[role=toolbar][aria-label=Formatting]'), title: 'Formatting',
        text: 'Headings, bold, math, figures, tables and more. Ω opens the symbols, and F1 lists every template.' },
      { target: () => document.querySelector('.preview-pane'), title: 'Live preview', text: preview },
      { target: () => [...document.querySelectorAll('#header-tools button')].find((b) => b.textContent?.trim() === 'Share'), title: 'Write together',
        text: p.role === 'owner'
          ? 'Invite your co-authors with a link. You see each other\'s cursors as you type.'
          : 'See who\'s in this project. Everyone\'s cursor shows up as they type.' },
    ];
  }
  function tipsDone(skippedAt: number | null) {
    tipsOpen = false;
    showTips = false;
    ontipsdone();
    const event = skippedAt ? { name: 'tips.skipped', props: { step: skippedAt } } : { name: 'tips.finished' };
    api('/me/tips', { method: 'POST' }).catch(() => {});
    api('/events', json('POST', { events: [event] })).catch(() => {});
  }
  $: lang = languageOf(current);
  $: kit = lang === 'plaintext' ? undefined : kits[lang];

  // File tree width in pixels (the Splitter works in percent) and folded state, remembered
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

  // Editor | preview: side and share, remembered
  // Inverted pages ("dark PDF"): on screen only, never in Download or Print
  let inverted = localStorage.getItem('typewrit-pdf-invert') === '1';
  function toggleInvert() {
    inverted = !inverted;
    localStorage.setItem('typewrit-pdf-invert', inverted ? '1' : '0');
  }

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

  // Spelling has its own button in the bar, showing the language, so people can see that it exists
  let spellButton: HTMLButtonElement | null = null;
  let spellOpen = false;
  let spellX = 0;
  let spellY = 0;
  let barWidth = 0; // a narrow bar keeps only the icon
  let spellLoading = false;
  $: spellBusy = spellLoading && $editorSettings.spellcheck;
  $: spellLabel = $editorSettings.spellcheck ? (spellLanguages.find((l) => l.id === spellLanguage)?.label ?? '') : 'Spelling off';
  function openSpelling() {
    const r = spellButton!.getBoundingClientRect();
    spellX = r.right - 208;
    spellY = r.bottom;
    spellOpen = true;
  }
  // The focused button goes with its word: move on to the next one, or Escape would no longer reach the dialog
  let dictionaryList: HTMLUListElement | undefined;
  async function removeWord(word: string) {
    const at = dictionaryWords.indexOf(word);
    const dialog = dictionaryList?.closest('[role=dialog]');
    dictionary?.delete(word);
    await tick();
    const buttons = dictionaryList?.querySelectorAll('button');
    (buttons?.[Math.min(at, buttons.length - 1)] ?? dialog?.querySelector<HTMLButtonElement>('.bx--modal-close'))?.focus();
  }
  function pickLanguage(language: SpellLocale) {
    spelling?.set('language', language);
    $editorSettings.spellcheck = true; // choosing a language means you want it checked
  }

  let quickOpen = false;
  $: paths = files && changes >= 0 ? [...files.keys()] : [];
  async function goToFile(path: string) {
    openFile(path);
    await tick();
    editor?.focus();
  }

  function keydown(e: KeyboardEvent) {
    if (e.key === 'Escape') logOpen = false;
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'e') {
      e.preventDefault();
      if (files) quickOpen = true;
    }
    if (k === 's') {
      e.preventDefault(); // everything is saved as you type, so Ctrl+S recompiles
      if (latex && files && !compiling) recompile();
      if (typst) typstCompile();
    }
    if (k === 'p' && (latex || typst)) {
      e.preventDefault();
      printPdf();
    }
  }
  // Full-screen loading screen: always at least a moment (the same for every type), Typst until its first preview
  let minShown = false;
  opening.set(undefined);
  let gaveUp = false;
  let slowTypst = false;
  const timers = [setTimeout(() => (minShown = true), 800), setTimeout(() => (gaveUp = true), 45_000), setTimeout(() => (slowTypst = true), 2500)];
  onDestroy(() => timers.forEach(clearTimeout));
  $: ready = !!files && (project?.type !== 'typst' || !!pdfData || errors.length > 0);
  $: loadingScreen = !notFound && !(minShown && (ready || gaveUp));
  $: loadingText = typst && files ? 'Starting the Typst compiler…' : 'Loading project…';
  $: loadingNote = typst && files && slowTypst ? 'The first time it downloads the compiler. After that it\'s cached.' : '';

  $: latex = project?.type === 'latex';
  $: typst = project?.type === 'typst';
  $: markdown = project?.type === 'markdown';
  $: hasPages = !!pdfData;

</script>

<svelte:window on:keydown={keydown} />
<svelte:head>{@html `<style>${cursorCss}</style>`}</svelte:head>

<!-- Moved into the app header -->
{#if project && !notFound}
  <div class="header-tools" use:toHeader>
    {#if guest}
      <div class="types" role="group" aria-label="Document type">
        {#each demoTypes as t (t.type)}
          <button type="button" class:on={t.type === guest} aria-pressed={t.type === guest} on:click={() => t.type !== guest && ontype(t.type)}>{t.label}</button>
        {/each}
      </div>
      <span class="demo-note" title="Nothing is saved: download your work or log in to keep it">Demo · not saved</span>
      <HeaderGlobalAction iconDescription="Download project (.zip)" tooltipAlignment="end" icon={DocumentDownload}
        on:click={() => { const s = snapshot(); downloadTexts(s.files, 'typewrit-demo'); }} />
      <button type="button" class="login-btn" on:click={onlogin}>Log in to keep it</button>
    {:else}
    {#if people.length}
      <UserAvatarGroup size="sm" max={4}>
        {#each people as p (p.id)}
          <button type="button" class="person" disabled={!p.file} on:click={() => goToPerson(p)}>
            <UserAvatar name={p.name} initials={initialsOf(p.name)} backgroundColor={colorOf(p.id)} status="online"
              tooltipText={p.file ? `${p.name} · ${p.file}` : p.name} />
          </button>
        {/each}
      </UserAvatarGroup>
    {/if}
    <HeaderGlobalAction iconDescription="Download project (.zip)" tooltipAlignment="end" icon={DocumentDownload}
      on:click={() => project && downloadZip(id, project.name)} />
    <span class="share-wrap">
      <HeaderGlobalAction iconDescription="Share" tooltipAlignment="end" icon={Share} on:click={() => (shareOpen = true)} />
      {#if requests}<span class="badge" aria-label="{requests} waiting for edit access">{requests}</span>{/if}
    </span>
    {/if}
  </div>
  {#if !guest}
    <ShareDialog bind:this={share} bind:open={shareOpen} beforeTemplate={sendPictures} projectId={id} projectName={project.name} me={user}
      role={project.role} {online} onleft={() => goto('/')} />
  {/if}
{/if}

<Modal passiveModal hasScrollingContent size="xs" modalHeading="Project dictionary" bind:open={dictionaryOpen}>
  {#if dictionaryWords.length}
    <p class="dictionary-note">Words that aren't marked as misspelled, for everyone in this project.</p>
    <ul class="dictionary" bind:this={dictionaryList}>
      {#each dictionaryWords as word (word)}
        <li>
          <span>{word}</span>
          <Button kind="ghost" size="small" iconOnly icon={TrashCan} tooltipPosition="left" iconDescription="Remove “{word}”"
            disabled={viewOnly} on:click={() => removeWord(word)} />
        </li>
      {/each}
    </ul>
  {:else}
    <p class="dictionary-note">No words yet. Right-click an underlined word to add it.</p>
  {/if}
</Modal>

{#if notFound}
  <div class="missing">
    <InlineNotification kind="info" lowContrast hideCloseButton title="Not found" subtitle="This project doesn't exist, or it isn't shared with you." />
    <Link href="/" icon={ArrowLeft}>All projects</Link>
  </div>
{:else}
{#snippet editorPane()}
  <section class="pane editor-pane">
    <div class="pane-bar" bind:clientWidth={barWidth}>
      <span class="label file" title={current}>{current}</span>
      {#if text && files && kit && !viewOnly}
        <span class="sep"></span>
        <EditorToolbar {editor} {kit} bind:symbolsOpen={$editorSettings.symbols} />
      {:else}
        <span class="fill"></span>
      {/if}
      {#if project?.role === 'viewer' && !guest}
        <Button kind="tertiary" size="field" disabled={requested} on:click={requestEdit}>{requested ? 'Edit access requested' : 'Request edit access'}</Button>
      {/if}
      {#if status !== WebSocketStatus.Connected && files}<span class="label offline">Reconnecting…</span>{/if}
      {#if commentsProvider && text && files}
        <Button kind="ghost" size="field" iconOnly icon={AddComment} class="cbar-toggle" tooltipPosition="bottom"
          iconDescription="Comments" bind:ref={commentButton} on:click={openCommentMenu} />
        <ContextMenu target={commentButton} bind:open={menuOpen} bind:x={menuX} bind:y={menuY}>
          <ContextMenuOption labelText="Add comment" icon={AddComment} on:click={startComment} />
          <ContextMenuOption labelText="Resolved comments ({resolvedList.length})" icon={CheckmarkOutline} disabled={!resolvedList.length}
            on:click={() => (resolvedOpen = true)} />
        </ContextMenu>
      {/if}
      {#if text && files && kit && !viewOnly && !guest}
        <button type="button" class="spell" class:compact={barWidth < 640} bind:this={spellButton} aria-haspopup="menu" aria-expanded={spellOpen}
          aria-label="Spelling and grammar: {spellLabel}{spellBusy ? ', loading' : ''}" title={spellBusy ? 'Loading spell checking…' : `Spelling and grammar: ${spellLabel}`} on:click={openSpelling}>
          {#if spellBusy}<span class="spell-busy"><InlineLoading /></span>{:else}<SpellCheck />{/if}{#if barWidth >= 640}<span>{spellLabel}</span>{/if}
        </button>
        <ContextMenu target={spellButton} bind:open={spellOpen} bind:x={spellX} bind:y={spellY}>
          <ContextMenuOption labelText="Spelling and grammar" selectable bind:selected={$editorSettings.spellcheck} />
          <ContextMenuDivider />
          <ContextMenuRadioGroup labelText="Spelling language" selectedId={spellLanguage}>
            {#each spellLanguages as l}
              <ContextMenuOption id={l.id} labelText={l.menu} on:click={() => pickLanguage(l.id)} />
            {/each}
          </ContextMenuRadioGroup>
          <ContextMenuDivider />
          <!-- Cancels the key press that chose it, or Enter would go on to press the dialog's close button -->
          <ContextMenuOption labelText="Project dictionary ({dictionaryWords.length})"
            on:click={(e) => { (e.detail instanceof Event ? e.detail : undefined)?.preventDefault(); dictionaryOpen = true; }} />
        </ContextMenu>
      {/if}
      <Button kind="ghost" size="field" iconOnly icon={ArrowsHorizontal} tooltipPosition="bottom"
        iconDescription={swapped ? 'Editor on the left' : 'Editor on the right'} on:click={swap} />
      <Button kind="ghost" size="field" iconOnly icon={Settings} tooltipPosition="bottom" tooltipAlignment="end"
        iconDescription="Editor settings" bind:ref={gear} on:click={openSettings} />
      <ContextMenu target={gear} bind:open={settingsOpen} bind:x={settingsX} bind:y={settingsY}>
        <ContextMenuOption labelText="Minimap" selectable bind:selected={$editorSettings.minimap} />
        <ContextMenuOption labelText="Word wrap" selectable bind:selected={$editorSettings.wordWrap} />
        {#if commentsProvider}
          <ContextMenuOption labelText="Show comments" selectable bind:selected={$editorSettings.comments} />
        {/if}
        <ContextMenuDivider />
        <ContextMenuRadioGroup labelText="Font size" selectedId={String($editorSettings.fontSize)}>
          {#each fontSizes as f}
            <ContextMenuOption id={f.id} labelText="{f.label} text"
              on:click={() => ($editorSettings.fontSize = Number(f.id))} />
          {/each}
        </ContextMenuRadioGroup>
      </ContextMenu>
    </div>
    {#if resolvedOpen && resolvedList.length}
      <ResolvedComments items={resolvedList} dark={theme === 'g100'} me={user.id} isOwner={project?.role === 'owner'} {current}
        onreopen={reopenComment} ondelete={removeComment} onclose={() => (resolvedOpen = false)} />
    {/if}
    <div class="body">
      {#if text && files}
        <div class="edrow" bind:clientWidth={rowWidth}>
          <div class="edcol">
            <Editor bind:this={editor} {files} {dictionary} spellcheck={$editorSettings.spellcheck && !guest} {spellLanguage} {text} path={current} mainFile={project?.mainFile ?? ''} awareness={provider.awareness ?? undefined} {theme} errors={fileErrors}
              readOnly={viewOnly} onscroll={(l) => (editorTop = l)} oncursor={(l) => (cursorLine = l)}
              comments={shownComments} activeComment={selectedComment} onmarks={(m, lost) => { marks = m; if (lost.join() !== lostComments.join()) lostComments = lost; }} onpick={(id) => (selectedComment = id)}
              oncomment={commentsProvider ? startComment : undefined} onspellloading={(l) => (spellLoading = l)} />
          </div>
          {#if marginItems.length}
            <CommentMargin items={marginItems} {marks} selected={selectedComment} dark={theme === 'g100'} me={user.id} isOwner={project?.role === 'owner'} {narrow} lost={lostComments}
              onselect={selectComment} onsubmit={submitComment} oncancel={() => (draft = undefined)}
              onreply={replyTo} onresolve={resolveComment} ondelete={removeComment} />
          {/if}
        </div>
      {:else if upload}
        <FilePreview projectId={id} path={current} blob={upload.blob} size={upload.size} />
      {:else}
        <div class="waiting"><InlineLoading description="Opening…" /></div>
      {/if}
    </div>
    {#if text && files && kit && $editorSettings.symbols && !viewOnly}
      <SymbolPalette {kit} onpick={(s) => editor?.insertSymbol(s)} onclose={() => ($editorSettings.symbols = false)} />
    {/if}
  </section>
{/snippet}

{#snippet previewPane()}
  <section class="pane preview-pane">
    {#if latex || typst}
      <div class="pane-bar">
        <span class="label">PDF</span>
        {#if guest && latex && stale && !compiling}<span class="label stale">Press Recompile (Ctrl+S) to update</span>{/if}
        <div class="tools" bind:clientWidth={toolsW}>
          {#each shownTools as t (t.id)}
            {#if t.id === 'pct'}
              <button class="pct" title="Actual size" on:click={t.run}>{Math.round(zoom * 100)}%</button>
            {:else if t.id === 'dl'}
              {#if hasPages}<span class="sep"></span>{/if}
              <Button kind="ghost" size="field" iconOnly icon={Download} iconDescription="Download PDF" tooltipPosition="bottom"
                href={pdfUrl || undefined} download={project ? pdfName(project) : 'report.pdf'} disabled={!pdfUrl} />
            {:else}
              <Button kind="ghost" size="field" iconOnly icon={t.icon} iconDescription={t.label} tooltipPosition="bottom"
                isSelected={t.on} disabled={t.disabled} on:click={t.run} />
            {/if}
          {/each}
          {#if hiddenTools.length}
            <Button kind="ghost" size="field" iconOnly icon={OverflowMenuHorizontal} iconDescription="More" tooltipPosition="bottom"
              bind:ref={toolsMore} on:click={openToolsMore} />
            <ContextMenu target={toolsMore} bind:open={toolsMoreOpen} bind:x={toolsMoreX} bind:y={toolsMoreY}>
              {#each hiddenTools as t (t.id)}
                <ContextMenuOption labelText={t.label} icon={t.icon} disabled={t.disabled} on:click={t.run} />
              {/each}
            </ContextMenu>
          {/if}
        </div>
        <Button class="btn-main recompile {compiling ? 'busy' : ''}" icon={Renew} on:click={() => (latex ? recompile() : typstCompile())} disabled={!files || compiling}>
          {compiling ? 'Compiling…' : 'Recompile'}
        </Button>
      </div>
      <div class="body" class:inverted>
        <PdfView bind:this={viewer} data={pdfData} bind:zoom bind:fit bind:pages onsource={latex && !guest ? showSource : undefined} />
        <div class="status">
          {#if errors.length && !errorClosed}
            {#key shown}
              <InlineNotification kind="error" lowContrast focusOnOpen={false} title={errors[0].msg}
                closeButtonDescription="Hide" on:close={() => { errorClosed = true; logOpen = false; }}>
                <svelte:fragment slot="subtitleChildren">
                  {#if where(errors[0])}<button class="jump" title="Go to the error" on:click={() => goTo(errors[0])}>{where(errors[0])}</button>{/if}
                </svelte:fragment>
                <button class="bx--link log-link" on:click={toggleLog} aria-expanded={logOpen}>Log</button>
              </InlineNotification>
            {/key}
          {:else if latex && !errors.length && took && shown}
            {#key shown}
              <InlineNotification kind={warned ? 'warning' : 'success'} lowContrast focusOnOpen={false} timeout={warned ? 0 : 4000}
                title={warned ? 'Compiled with warnings' : 'Compiled'}
                subtitle="{pages} page{pages === 1 ? '' : 's'} · {took.toFixed(1)} s" closeButtonDescription="Hide"
                on:close={() => (logOpen = false)}>
                {#if warned}<button class="bx--link log-link" on:click={toggleLog} aria-expanded={logOpen}>Log</button>{/if}
              </InlineNotification>
            {/key}
          {/if}
          {#if (errors.length || warned) && logOpen}
            <div class="log-pop" role="dialog" aria-label="Compile log">
              <div class="log-head">
                <span>Compile log</span>
                <span class="log-actions">
                  <button on:click={copyLog} aria-label="Copy log" title={copied ? 'Copied' : 'Copy log'}>
                    {#if copied}<Checkmark size={16} />{:else}<Copy size={16} />{/if}
                  </button>
                  <button on:click={() => (logOpen = false)} aria-label="Close log" title="Close"><Close size={16} /></button>
                </span>
              </div>
              <div class="log-lines" bind:this={logBox}>
                {#each log.split('\n') as l}<div class:hit={isErrorLine(l)}>{l || ' '}</div>{/each}
              </div>
            </div>
          {/if}
        </div>
      </div>
    {:else if markdown}
      <div class="pane-bar">
        <span class="label">Preview</span>
        <span class="label file md-file" title={mdPath}>{mdPath}</span>
      </div>
      <div class="body">
        {#if files && mdEntry instanceof Y.Text}
          <MarkdownView source={mdSource} path={mdPath} {files} projectId={id} top={current === mdPath ? editorTop : 1}
            onjump={jumpTo} onopen={openFile} />
        {/if}
      </div>
    {/if}
  </section>
{/snippet}

{#if quickOpen && project}
  <QuickOpen {paths} {current} mainFile={project.mainFile} onopen={goToFile} onclose={() => (quickOpen = false)} />
{/if}

{#if tipsOpen}<Tips {tips} ondone={tipsDone} />{/if}

{#if namePrompt && project && !loadingScreen}
  <Modal open size="sm" class="name-project" modalHeading="Name your project" primaryButtonText="Start writing" primaryButtonDisabled={!newName.trim() || naming}
    secondaryButtonText={project.role === 'owner' && Date.now() - Date.parse(project.updatedAt) < 600_000 ? 'Discard this copy' : ''}
    preventCloseOnClickOutside selectorPrimaryFocus="#new-project-name" on:close={(e) => e.preventDefault()} on:submit={nameProject} on:click:button--secondary={discardCopy}>
    <form on:submit|preventDefault={nameProject}>
      <TextInput id="new-project-name" labelText="Name" placeholder={project.name} helperText="This is your own copy of “{project.name}”. Pick a name for it." bind:value={newName} maxlength={100} />
      {#if nameError}<InlineNotification kind="error" lowContrast hideCloseButton title={nameError} />{/if}
    </form>
  </Modal>
{/if}

<div class="shell">
<Splitter bind:size={treeSize} bind:collapsed={treeCollapsed} min="160px" max="480px" collapsedSize="48px"
  separatorLabel="Resize file tree" on:resize={saveTree}>
  <aside slot="start" class="files">
    {#if files && project}
      <FileTree projectId={id} {files} {current} mainFile={project.mainFile} type={project.type} collapsed={treeCollapsed}
          {present} readonly={viewOnly} guest={!!guest}
        onopen={openFile} onmain={setMain} onrenamed={renamed} onmoving={movingFiles} ondeleted={filesDeleted}
        oncollapse={() => (treeCollapsed = true)} onexpand={() => (treeCollapsed = false)}
        onoutline={['latex', 'typst', 'markdown'].includes(languageOf(current)) ? () => { localStorage.setItem('typewrit-outline', '1'); treeCollapsed = false; } : undefined} />
      {#if !treeCollapsed}<Outline {text} language={languageOf(current)} line={cursorLine} onjump={(l) => editor?.jump(l)} />{/if}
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

{#if loadingScreen}
  <Loading name={project?.name} text={loadingText} note={loadingNote} />
{/if}

<style>
  .header-tools { display: flex; align-items: center; gap: 8px; }
  .header-tools :global(.bx--user-avatar-group) { padding: 0 4px; }
  .person { padding: 0; border: 0; background: none; cursor: pointer; display: inline-flex; }
  .person:disabled { cursor: default; }
  .share-wrap { position: relative; display: inline-flex; }
  .badge { position: absolute; top: 6px; right: 4px; min-width: 16px; height: 16px; padding: 0 4px; box-sizing: border-box; border-radius: 8px; background: var(--cds-support-error); color: #fff; font-size: 11px; line-height: 16px; text-align: center; pointer-events: none; }
  .types { display: flex; align-self: stretch; }
  .types button {
    all: unset; cursor: pointer; padding: 0 12px; display: flex; align-items: center; font-size: 14px; color: #c6c6c6;
    box-shadow: inset 0 -2px 0 transparent;
  }
  .types button:hover { background: #333; color: #fff; }
  .types button:focus-visible { outline: 2px solid #fff; outline-offset: -2px; }
  .types button.on { color: #fff; box-shadow: inset 0 -2px 0 var(--cds-interactive, #4589ff); }
  .login-btn {
    all: unset; cursor: pointer; margin: 0 8px; padding: 0 12px; height: 32px; display: flex; align-items: center; font-size: 14px; color: #fff; background: var(--cds-button-primary, #0f62fe);
  }
  .login-btn:hover { background: var(--cds-button-primary-hover, #0353e9); }
  .login-btn:focus-visible { outline: 2px solid #fff; outline-offset: -4px; }
  .demo-note { margin: 0 12px; font-size: 12px; color: #c6c6c6; white-space: nowrap; }
  /* The name tag on another person's cursor (its colour is set per person, see cursorCss) */
  :global(.yRemoteSelectionHead::after) {
    position: absolute; top: -16px; left: -2px; padding: 0 4px; border-radius: 2px 2px 2px 0;
    font: 11px/16px "IBM Plex Sans", sans-serif; color: #fff; white-space: nowrap; pointer-events: none; z-index: 10;
  }
  .missing { max-width: 1056px; margin: 0 auto; padding: 48px 16px; display: flex; flex-direction: column; align-items: flex-start; gap: 16px; }

  .shell {
    position: fixed; top: 3rem; left: 0; right: 0; bottom: 0;
    background: var(--cds-background); color: var(--cds-text-primary);
  }
  .shell :global(.bx--splitter) { height: 100%; }
  .files { display: flex; flex-direction: column; height: 100%; overflow: hidden; }
  .files > :global(.pane) { flex: 1 1 0; min-height: 0; height: auto; }
  .split { height: 100%; }
  .pane { height: 100%; display: flex; flex-direction: column; min-width: 0; overflow: hidden; }
  .editor-pane { position: relative; }
  .edrow { position: absolute; inset: 0; display: flex; }
  .edcol { flex: 1; min-width: 0; position: relative; }
  .editor-pane, .preview-pane { background: var(--cds-layer-01); }
  .file { flex: 0 1 auto; max-width: 40%; min-width: 32px; }
  .fill { flex: 1; }
  .offline, .stale { flex: none; margin: 0 8px; color: var(--cds-text-helper); }
  .body { flex: 1; min-height: 0; position: relative; }
  .body.inverted :global(.page) { background: #000; }
  .body.inverted :global(.page > *) { filter: invert(1) hue-rotate(180deg); }
  .waiting { padding: 16px; }
  .tools { flex: 1; min-width: 0; display: flex; align-items: center; margin-left: 8px; overflow: hidden; }
  /* Recompile: the main button, the bar's full height, at its right end */
  .pane-bar :global(.recompile.bx--btn) { flex: none; height: 47px; min-height: 47px; margin-left: 8px; padding-right: 56px; }
  .pane-bar :global(.recompile.busy .bx--btn__icon) { animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .pct {
    all: unset; flex: none; cursor: pointer; width: 44px; height: 40px; line-height: 40px; text-align: center;
    font-size: 12px; font-variant-numeric: tabular-nums; color: var(--cds-text-secondary);
  }
  .pct:hover { background: var(--cds-layer-hover-01); color: var(--cds-text-primary); }
  .pct:focus-visible { outline: 2px solid var(--cds-focus); outline-offset: -2px; }
  .spell {
    all: unset; flex: none; cursor: pointer; display: flex; align-items: center; gap: 6px; height: 40px; padding: 0 10px;
    font-size: 12px; white-space: nowrap; color: var(--cds-text-secondary);
  }
  .spell.compact { padding: 0 12px; }
  /* Carbon's inline spinner, in the icon's place and size */
  .spell-busy { display: flex; align-items: center; justify-content: center; width: 16px; height: 16px; }
  .spell-busy :global(.bx--inline-loading) { width: auto; min-height: 0; }
  .spell-busy :global(.bx--inline-loading__animation) { margin: 0; }
  .dictionary-note { margin-bottom: 12px; color: var(--cds-text-secondary); }
  .dictionary li { display: flex; align-items: center; justify-content: space-between; gap: 8px; border-top: 1px solid var(--cds-ui-03); }
  .dictionary span { min-width: 0; overflow-wrap: anywhere; }
  .spell:hover { background: var(--cds-layer-hover-01); color: var(--cds-text-primary); }
  .spell:focus-visible { outline: 2px solid var(--cds-focus); outline-offset: -2px; }

  /* Compile status: a card at the top of the PDF with a bar of the status colour; the log opens below */
  .status {
    position: absolute; top: 16px; left: 16px; right: 16px; z-index: 5; max-height: calc(100% - 32px);
    display: flex; flex-direction: column; gap: 8px; pointer-events: none;
  }
  .status > :global(*) { pointer-events: auto; }
  .status :global(.bx--inline-notification) {
    --bar: var(--cds-support-error);
    flex: none; max-width: none; min-height: 48px; margin: 0; border: 0;
    background: var(--cds-layer-01); color: var(--cds-text-primary);
    box-shadow: inset 3px 0 0 var(--bar), var(--notice-shadow);
  }
  .status :global(.bx--inline-notification--success) { --bar: var(--cds-support-success); }
  .status :global(.bx--inline-notification::before) { display: none; }
  .status :global(.bx--inline-notification__icon) { width: 18px; height: 18px; }
  .status :global(.bx--inline-notification__text-wrapper) { flex-wrap: wrap; align-items: baseline; column-gap: 8px; }
  .status :global(.bx--inline-notification__subtitle) { color: var(--cds-text-secondary); }
  .status :global(.bx--inline-notification__close-button) { width: 40px; height: 40px; top: 4px; }
  .jump { all: unset; cursor: pointer; color: var(--cds-text-secondary); }
  .jump:hover { color: var(--cds-text-primary); text-decoration: underline; }
  .jump:focus-visible { outline: 2px solid var(--cds-focus); }
  .log-link { margin-left: 16px; padding: 0; border: 0; background: none; cursor: pointer; font: inherit; }
  .log-pop {
    flex: 0 1 auto; min-height: 0; display: flex; flex-direction: column;
    background: var(--cds-layer-01); box-shadow: var(--notice-shadow);
  }
  .log-head {
    display: flex; align-items: center; justify-content: space-between; flex: none;
    padding: 4px 4px 4px 16px; border-bottom: 1px solid var(--divider);
    font-size: 12px; color: var(--cds-text-secondary);
  }
  .log-actions { display: flex; }
  .log-head button { all: unset; cursor: pointer; display: grid; place-items: center; width: 28px; height: 28px; color: var(--cds-text-secondary); }
  .log-head button:hover { background: var(--cds-layer-hover-01); color: var(--cds-text-primary); }
  .log-lines {
    overflow: auto; padding: 12px 16px; white-space: pre-wrap;
    font: 12px/18px "IBM Plex Mono", ui-monospace, monospace; color: var(--cds-text-secondary);
  }
  .log-lines .hit { color: var(--cds-text-error); font-weight: 600; }
  .md-file { margin-left: 12px; color: var(--cds-text-helper); }

  /* A grip on the splitter's line, only while the pointer is near (or dragging / keyboard focus) */
  .shell :global(.bx--splitter__separator::before) {
    content: ""; position: absolute; z-index: 1; top: 50%; left: 50%; transform: translate(-50%, -50%);
    width: 4px; height: 32px; border-radius: 2px;
    background: var(--cds-border-strong-01); opacity: 0;
    transition: opacity .15s, background-color .15s;
  }
  :global(.name-project .bx--modal-close) { display: none; }
  :global(.name-project .bx--modal-container) { max-width: 440px; }
  .shell :global(.bx--splitter__separator:hover::before),
  .shell :global(.bx--splitter__separator:focus-visible::before) { opacity: 1; }
  .shell :global(.bx--splitter__separator--hover::before),
  .shell :global(.bx--splitter--resizing > .bx--splitter__separator::before) { opacity: 1; background: var(--cds-interactive); }
</style>
