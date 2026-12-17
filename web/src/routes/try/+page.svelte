<script lang="ts">
  // The guest demo: the real editor with the document in this tab only (see Project's `guest`).
  // Limits for show: 15 minutes or 10 LaTeX compiles, then it's read-only until the guest logs in; the server enforces its own.
  import { onDestroy } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import { Modal } from 'carbon-components-svelte';
  import { crumb, theme } from '../../lib/session';
  import { demoTypes } from '../../lib/demo';
  import { downloadTexts } from '../../lib/zip';
  import type { ProjectType } from '../../lib/api';
  import Project from '../../project/Project.svelte';
  import Providers from '../../landing/Providers.svelte';

  const MINUTES = 15;
  const COMPILES = 10;

  let type = $state<ProjectType>('latex');
  let edited = $state(false);
  let asking = $state<ProjectType | undefined>();
  let editor = $state<InstanceType<typeof Project>>();
  let locked = $state(false);
  let why = $state<'time' | 'compiles' | ''>('');
  let loginOpen = $state(false);
  let compiles = 0;
  let leaving = false; // on its way to the login: no "leave this page?"

  const label = (t: ProjectType) => demoTypes.find((d) => d.type === t)!.label;
  function choose(t: ProjectType) {
    if (edited) asking = t;
    else type = t;
  }
  function confirm() {
    if (asking) type = asking;
    asking = undefined;
    edited = false;
  }

  function lock(reason: 'time' | 'compiles') {
    if (locked) return;
    locked = true;
    why = reason;
    loginOpen = true;
  }
  const timer = setTimeout(() => lock('time'), MINUTES * 60_000);
  onDestroy(() => {
    clearTimeout(timer);
    crumb.set(undefined);
  });

  // The document goes through the login in this tab's session storage, and becomes the new project (the layout imports it)
  function keep() {
    leaving = true;
    try { sessionStorage.setItem('typewrit-demo', JSON.stringify(editor!.snapshot())); } catch { /* nothing to carry over */ }
  }

  beforeNavigate((nav) => {
    if (edited && !leaving && (nav.willUnload || !window.confirm("Leave the demo? What you wrote isn't saved."))) nav.cancel();
  });
</script>

<svelte:window onbeforeunload={(e) => { if (edited && !leaving) e.preventDefault(); }} />

{#key type}
  <Project bind:this={editor} id="demo" theme={$theme} user={{ id: 'guest', name: 'Guest' }} guest={type} {locked}
    ontype={choose} ondirty={() => (edited = true)} onlogin={() => (loginOpen = true)}
    oncompile={() => { if (++compiles >= COMPILES) lock('compiles'); }}
    onproject={(p) => crumb.set(p && { name: p.name, type: p.type })} />
{/key}

<Modal preventCloseOnClickOutside={false} size="xs" open={!!asking} modalHeading={asking ? `Switch to ${label(asking)}?` : ''}
  primaryButtonText="Switch" secondaryButtonText="Keep editing"
  on:click:button--primary={confirm} on:click:button--secondary={() => (asking = undefined)} on:close={() => (asking = undefined)}>
  <p>The demo starts over with a {asking ? label(asking) : ''} example. What you've written here is not saved and will be lost.</p>
</Modal>

<Modal passiveModal bind:open={loginOpen} size="xs"
  modalHeading={why === 'time' ? `Your ${MINUTES} minutes are up` : why === 'compiles' ? `That was your ${COMPILES} LaTeX compiles` : 'Keep your work'}>
  {#if locked}<p class="text"><strong>The demo is read-only now.</strong></p>{/if}
  <p class="text">Log in and this document becomes your first project: saved, with writing together and no demo limits. It's free, and there's no password.</p>
  <Providers kind="tertiary" stacked page="try" returnTo="/" onbefore={keep} />
  <p class="or">Or <button type="button" class="link" onclick={() => downloadTexts(editor!.snapshot().files, 'typewrit-demo')}>download it as a .zip</button></p>
</Modal>

<style>
  .text { margin-bottom: 16px; }
  .or { margin: 16px 0 0; color: var(--cds-text-secondary); }
  .link { all: unset; cursor: pointer; color: var(--cds-link-primary); }
  .link:hover { text-decoration: underline; }
  .link:focus-visible { outline: 2px solid var(--cds-focus); }
</style>
