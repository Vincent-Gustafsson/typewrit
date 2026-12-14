<script lang="ts">
  import { Theme, Header, HeaderUtilities, HeaderGlobalAction, InlineLoading, InlineNotification, Link } from 'carbon-components-svelte';
  import ArrowLeft from 'carbon-icons-svelte/lib/ArrowLeft.svelte';
  import Logout from 'carbon-icons-svelte/lib/Logout.svelte';
  import Light from 'carbon-icons-svelte/lib/Light.svelte';
  import Asleep from 'carbon-icons-svelte/lib/Asleep.svelte';
  import Dashboard from 'carbon-icons-svelte/lib/Dashboard.svelte';
  import { currentUser, logout, justLoggedIn } from './lib/auth';
  import { api, type Me, type Project } from './lib/api';
  import Projects from './home/Projects.svelte';
  import Login from './login/Login.svelte';
  import Signup from './login/Signup.svelte';
  import Doc from './Doc.svelte';
  import LogoGlyph from './lib/LogoGlyph.svelte';
  import { trackPage } from './lib/umami';

  let theme = document.documentElement.getAttribute('theme') as 'g10' | 'g100';
  $: dark = theme === 'g100';
  function toggleTheme() {
    theme = dark ? 'g10' : 'g100';
    document.cookie = `typewrit-theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }

  const docs: Record<string, string> = { '/terms': 'Terms of Service', '/privacy': 'Privacy Policy' };
  let path = location.pathname; // read again after login: Keycloak's redirect back puts the page you came from here
  const doc = docs[location.pathname];

  let state: 'loading' | 'out' | 'in' | 'error' = 'loading';
  let me: Me | undefined;
  let error = '';
  let slow = false;
  setTimeout(() => (slow = true), 1200);

  const fonts = Promise.race([
    Promise.all(['300 32px "IBM Plex Sans"', '600 32px "IBM Plex Sans"'].map((f) => document.fonts.load(f))),
    new Promise((r) => setTimeout(r, 1500)),
  ]);
  let welcome = false;

  if (!doc) {
    currentUser()
      .then(async (user) => {
        if (!user) return (state = 'out');
        path = location.pathname;
        [me] = await Promise.all([api<Me>('/me'), fonts]);
        welcome = justLoggedIn || !sessionStorage.getItem('typewrit-welcomed');
        state = 'in';
      })
      .catch((e) => {
        error = String(e);
        state = 'error';
      })
      .finally(liftCurtain);
  } else liftCurtain();

  function liftCurtain() {
    const root = document.documentElement;
    if (!root.classList.contains('curtain')) return;
    requestAnimationFrame(() => root.classList.add('lift'));
    setTimeout(() => root.classList.remove('curtain', 'lift'), 700);
  }
  $: if (me?.signedUp && welcome) sessionStorage.setItem('typewrit-welcomed', '1');

  $: projectId = path.match(/^\/p\/([^/]+)$/)?.[1];

  // /join/<token>: an invite link. Joins the project (after login and sign-up, if needed), then opens it.
  let joinError = '';
  $: joinToken = path.match(/^\/join\/([\w-]+)$/)?.[1];
  $: if (me?.signedUp && joinToken) join(joinToken);
  async function join(token: string) {
    try {
      const { projectId } = await api<{ projectId: string }>(`/invites/${token}`, { method: 'POST' });
      history.replaceState(null, '', `/p/${projectId}`);
      path = location.pathname;
    } catch (e) {
      joinError = (e as Error).message;
    }
  }
  let project: Project | undefined;
  // Monaco and the editor are big: only load them on a project's page
  const loadProject = () => import('./project/Project.svelte').then((m) => m.default);
  // The admin site and its charts: only for admins
  const loadAdmin = () => import('./admin/Admin.svelte').then((m) => m.default);
  $: adminPage = path === '/admin' && me?.signedUp && me.admin;

  $: inApp = !!doc || state === 'error' || (state === 'loading' && slow) || !!me?.signedUp;

  // What Umami sees: the page shown, as a route (never a project id or an invite token)
  $: route = doc
    ? location.pathname
    : state === 'out'
      ? '/login'
      : me && !me.signedUp
        ? '/welcome'
        : me?.signedUp
          ? me.blocked ? '/paused' : adminPage ? '/admin' : joinToken ? '/join/:token' : projectId ? '/p/:id' : '/'
          : '';
  $: if (route) trackPage(route);
</script>

<Theme {theme} />

{#if state === 'out'}
  <Login {theme} onToggleTheme={toggleTheme} />
{:else if me && !me.signedUp}
  <Signup {theme} onToggleTheme={toggleTheme} suggestedName={me.suggestedName} tosVersion={me.tosVersion} onDone={(m) => { welcome = true; me = m; }} />
{:else if inApp}
  <Header href="/">
    <svelte:fragment slot="platform"><span class="logo" aria-hidden="true"><LogoGlyph /></span>typewrit</svelte:fragment>
    {#if project}<span class="divider" aria-hidden="true"></span><span class="crumb">{project.name}</span>{/if}
    {#if adminPage}<span class="divider" aria-hidden="true"></span><span class="crumb">Admin</span>{/if}
    <HeaderUtilities>
      <div id="header-tools"></div> <!-- a page's own tools (the project page: who's here, Share) -->
      <HeaderGlobalAction iconDescription={dark ? 'Light theme' : 'Dark theme'} tooltipAlignment="end" icon={dark ? Light : Asleep} on:click={toggleTheme} />
      {#if me?.signedUp && me.admin && !adminPage}
        <HeaderGlobalAction iconDescription="Admin" tooltipAlignment="end" icon={Dashboard} on:click={() => (location.href = '/admin')} />
      {/if}
      {#if me?.signedUp}
        <HeaderGlobalAction iconDescription="Log out" tooltipAlignment="end" icon={Logout} on:click={logout} />
      {/if}
    </HeaderUtilities>
  </Header>

  <main>
    {#if doc}
      <Doc title={doc} />
    {:else if state === 'loading'}
      <div class="narrow-page"><InlineLoading description="Logging you in…" /></div>
    {:else if state === 'error'}
      <div class="narrow-page"><InlineNotification kind="error" lowContrast hideCloseButton title="Something went wrong" subtitle={error} /></div>
    {:else if me?.signedUp && me.blocked}
      <div class="narrow-page">
        <h1>Your account is paused</h1>
        <p class="sub">An admin has blocked this account, so your projects can't be opened right now. If you think that's a mistake, get in touch with whoever runs typewrit.</p>
      </div>
    {:else if adminPage && me?.signedUp}
      {#await loadAdmin() then AdminPage}
        <AdminPage {theme} me={me.user.id} />
      {/await}
    {:else if me?.signedUp && joinToken}
      <div class="narrow-page">
        {#if joinError}
          <InlineNotification kind="info" lowContrast hideCloseButton title="Can't join" subtitle={joinError} />
          <Link href="/" icon={ArrowLeft}>All projects</Link>
        {:else}
          <InlineLoading description="Joining the project…" />
        {/if}
      </div>
    {:else if me?.signedUp && projectId}
      {#await loadProject() then ProjectPage}
        <ProjectPage id={projectId} {theme} user={me.user} onproject={(p) => (project = p)} />
      {/await}
    {:else if me?.signedUp}
      <Projects user={me.user} {welcome} />
    {/if}
  </main>
{/if}

<style>
  main {
    padding-top: 48px;
  }
  #header-tools { display: flex; align-items: center; }
  .divider { flex: none; width: 1px; height: 20px; background: var(--divider); }
  .crumb {
    padding-left: 16px; font-size: 14px; color: var(--cds-text-secondary);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
</style>
