<script lang="ts">
  import 'carbon-components-svelte/css/all.css';
  import '@fontsource/ibm-plex-sans/300.css';
  import '@fontsource/ibm-plex-sans/400.css';
  import '@fontsource/ibm-plex-sans/600.css';
  import '@fontsource/ibm-plex-mono/400.css';
  import '../app.css';
  import { onMount, type Snippet } from 'svelte';
  import { installErrorReporter } from '../lib/report';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { Theme, Header, HeaderUtilities, HeaderGlobalAction, InlineLoading, InlineNotification } from 'carbon-components-svelte';
  import Light from 'carbon-icons-svelte/lib/Light.svelte';
  import Asleep from 'carbon-icons-svelte/lib/Asleep.svelte';
  import Dashboard from 'carbon-icons-svelte/lib/Dashboard.svelte';
  import { loadConfig, setMemberHint, takeJustLoggedIn } from '../lib/auth';
  import { api, json, type Me, type Project } from '../lib/api';
  import { crumb, me, opening, theme, toggleTheme, welcome } from '../lib/session';
  import { trackEvent, trackPage } from '../lib/umami';
  import { dismissNotice, noticeDismissed, outdatedBrowser } from '../lib/browser-check';
  import Landing from '../landing/Landing.svelte';
  import SignupDialog from '../landing/SignupDialog.svelte';
  import Account from '../Account.svelte';
  import Loading from '../project/Loading.svelte';
  import LogoGlyph from '../lib/LogoGlyph.svelte';
  import TypeIcon from '../lib/TypeIcon.svelte';

  let { children }: { children: Snippet } = $props();

  let status = $state<'loading' | 'out' | 'in' | 'error'>('loading');
  let error = $state('');
  let slow = $state(false);
  // Carbon's Theme sets the page's theme, so it waits until the saved theme is read from the page
  let themeReady = $state(false);

  const routeId = $derived(page.route.id);
  const isDoc = $derived(routeId === '/terms' || routeId === '/privacy' || routeId === '/faq');
  const isTry = $derived(routeId === '/try'); // the guest demo: for anyone, logged in or not
  const dark = $derived($theme === 'g100');
  const signedUp = $derived($me?.signedUp ? $me : undefined);
  const adminPage = $derived(routeId === '/admin' && !!signedUp?.admin);

  let outdated = $state(false);

  onMount(async () => {
    installErrorReporter();
    if (outdatedBrowser() && !noticeDismissed()) {
      outdated = true;
      trackEvent('outdated-browser'); // anonymous: how many visitors are behind, to decide how far back to support
    }
    theme.set(document.documentElement.getAttribute('theme') === 'g100' ? 'g100' : 'g10');
    themeReady = true;
    setTimeout(() => (slow = true), 1200);
    const fonts = Promise.race([
      Promise.all(['300 32px "IBM Plex Sans"', '600 32px "IBM Plex Sans"'].map((f) => document.fonts.load(f))),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
    const justIn = takeJustLoggedIn();
    try {
      await loadConfig();
      const m = await api<Me>('/me');
      await fonts;
      welcome.set(justIn || !sessionStorage.getItem('typewrit-welcomed'));
      me.set(m);
      setMemberHint(m.signedUp);
      status = 'in';
    } catch (e) {
      if ((e as { status?: number }).status === 401) {
        setMemberHint(false);
        status = 'out';
      } else {
        error = String(e);
        status = 'error';
      }
    }
    liftCurtain();
  });

  function liftCurtain() {
    const root = document.documentElement;
    if (!root.classList.contains('curtain')) return;
    requestAnimationFrame(() => root.classList.add('lift'));
    setTimeout(() => root.classList.remove('curtain', 'lift'), 700);
  }

  $effect(() => {
    if (signedUp && $welcome) sessionStorage.setItem('typewrit-welcomed', '1');
  });

  // A demo document (/try) carried through the login becomes a normal project
  let importing = false;
  $effect(() => {
    const saved = signedUp && !signedUp.blocked && !importing ? sessionStorage.getItem('typewrit-demo') : null;
    if (!saved) return;
    importing = true;
    sessionStorage.removeItem('typewrit-demo');
    importDemo(saved);
  });
  async function importDemo(saved: string) {
    try {
      const { type, files } = JSON.parse(saved);
      const p = await api<Project>('/projects', json('POST', { name: 'My first report', type, files }));
      api('/events', json('POST', { events: [{ name: 'demo.imported', props: { type } }] })).catch(() => {});
      trackEvent('try-signup');
      goto(`/p/${p.id}`);
    } catch { /* the document is gone; the home page opens as usual */ }
  }

  // Reported to Umami as a route, never with ids or tokens
  const route = $derived.by(() => {
    if (!routeId) return '';
    if (isDoc || isTry) return routeId;
    if (status === 'out') return routeId === '/' ? '/landing' : routeId === '/join/[token]' ? '/join/:token' : routeId === '/t/[token]' ? '/t/:token' : '/login';
    if (status !== 'in') return '';
    if (!signedUp) return '/welcome';
    if (signedUp.blocked) return '/paused';
    return routeId.replace(/\[(\w+)\]/g, ':$1');
  });
  $effect(() => {
    if (route) trackPage(route);
  });
</script>

{#if themeReady}<Theme theme={$theme} />{/if}

{#snippet shell()}
  <Header href="/">
    <svelte:fragment slot="platform"><span class="logo" aria-hidden="true"><LogoGlyph /></span>typewrit</svelte:fragment>
    {#if $crumb && (routeId === '/p/[id]' || isTry)}<span class="divider" aria-hidden="true"></span><span class="crumb"><TypeIcon type={$crumb.type} size={20} /><span class="crumb-name">{$crumb.name}</span></span>{/if}
    {#if routeId === '/admin'}<span class="divider" aria-hidden="true"></span><span class="crumb">Admin</span>{/if}
    <HeaderUtilities>
      <div id="header-tools"></div>
      <HeaderGlobalAction iconDescription={dark ? 'Light theme' : 'Dark theme'} tooltipAlignment="end" icon={dark ? Light : Asleep} on:click={toggleTheme} />
      {#if signedUp?.admin && !adminPage}
        <HeaderGlobalAction iconDescription="Admin" tooltipAlignment="end" icon={Dashboard} on:click={() => goto('/admin')} />
      {/if}
      {#if signedUp}
        <Account user={signedUp.user} />
      {/if}
    </HeaderUtilities>
  </Header>

  {#if outdated}
    <div class="outdated"><InlineNotification kind="warning" lowContrast title="Your browser is out of date." subtitle="Some parts of typewrit may not work. Updating your browser fixes it." on:close={() => { dismissNotice(); outdated = false; }} /></div>
  {/if}

  <main>
    {#if isDoc || isTry}
      {@render children()}
    {:else if status === 'loading'}
      <div class="narrow-page"><InlineLoading description="Logging you in…" /></div>
    {:else if status === 'error'}
      <div class="narrow-page"><InlineNotification kind="error" lowContrast hideCloseButton title="Something went wrong" subtitle={error} /></div>
    {:else if signedUp?.blocked}
      <div class="narrow-page">
        <h1>Your account is paused</h1>
        <p class="sub">An admin has blocked this account, so your projects can't be opened right now. If you think that's a mistake, get in touch with whoever runs typewrit.</p>
      </div>
    {:else}
      {@render children()}
    {/if}
  </main>
{/snippet}

{#if isDoc || isTry}
  {@render shell()}
{:else if status === 'out'}
  {#if routeId === '/'}
    {@render children()}
  {:else}
    <!-- Any page behind the login shows the landing page; logging in from it comes back here (an invite link joins) -->
    <div class="landing-wrap"><Landing theme={$theme} onToggleTheme={toggleTheme} /></div>
  {/if}
{:else if status === 'loading' && routeId === '/'}
  {@render children()}
{:else if $me && !$me.signedUp}
  <div class="landing-wrap"><Landing theme={$theme} onToggleTheme={toggleTheme} /></div>
  <SignupDialog suggestedName={$me.suggestedName} returning={$me.returning} tosVersion={$me.tosVersion}
    onDone={(m) => { welcome.set(true); me.set(m); setMemberHint(true); }} />
{:else if status === 'loading' && routeId === '/p/[id]'}
  <Loading text="Loading project…" handoff />
{:else if status !== 'loading' || slow}
  {@render shell()}
{/if}

{#if $opening}<Loading name={$opening.name} text="Loading project…" handoff />{/if}

<style>
  main {
    padding-top: 48px;
  }
  .outdated { position: fixed; top: 56px; left: 50%; transform: translateX(-50%); z-index: 8000; width: max-content; max-width: calc(100vw - 16px); }
  #header-tools { display: flex; align-items: center; }
  .divider { flex: none; width: 1px; height: 20px; background: var(--divider); }
  .crumb { display: flex; align-items: center; gap: 10px; min-width: 0; padding-left: 16px; font-size: 14px; color: var(--cds-text-secondary); }
  .crumb-name { line-height: 20px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
</style>
