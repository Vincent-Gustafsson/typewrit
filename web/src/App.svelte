<script lang="ts">
  import { Theme, Header, HeaderUtilities, HeaderGlobalAction, InlineLoading, InlineNotification } from 'carbon-components-svelte';
  import Logout from 'carbon-icons-svelte/lib/Logout.svelte';
  import Light from 'carbon-icons-svelte/lib/Light.svelte';
  import Asleep from 'carbon-icons-svelte/lib/Asleep.svelte';
  import { currentUser, logout, justLoggedIn } from './lib/auth';
  import { api, type Me, type Project } from './lib/api';
  import Projects from './home/Projects.svelte';
  import Login from './login/Login.svelte';
  import Signup from './login/Signup.svelte';
  import Doc from './Doc.svelte';

  let theme = document.documentElement.getAttribute('theme') as 'g10' | 'g100';
  $: dark = theme === 'g100';
  function toggleTheme() {
    theme = dark ? 'g10' : 'g100';
    document.cookie = `typewrit-theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }

  const docs: Record<string, string> = { '/terms': 'Terms of Service', '/privacy': 'Privacy Policy' };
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

  const projectId = location.pathname.match(/^\/p\/([^/]+)$/)?.[1];
  let project: Project | undefined;
  $: if (projectId && me?.signedUp && !project) {
    api<Project>(`/projects/${projectId}`).then((p) => (project = p)).catch((e) => (error = String(e)));
  }

  $: inApp = !!doc || state === 'error' || (state === 'loading' && slow) || !!me?.signedUp;
</script>

<Theme {theme} />

{#if state === 'out'}
  <Login {theme} onToggleTheme={toggleTheme} />
{:else if me && !me.signedUp}
  <Signup {theme} onToggleTheme={toggleTheme} suggestedName={me.suggestedName} tosVersion={me.tosVersion} onDone={(m) => { welcome = true; me = m; }} />
{:else if inApp}
  <Header href="/">
    <svelte:fragment slot="platform"><span class="logo" aria-hidden="true">∂</span>typewrit</svelte:fragment>
    {#if project}<span class="divider" aria-hidden="true"></span><span class="crumb">{project.name}</span>{/if}
    <HeaderUtilities>
      <HeaderGlobalAction iconDescription={dark ? 'Light theme' : 'Dark theme'} tooltipAlignment="end" icon={dark ? Light : Asleep} on:click={toggleTheme} />
      {#if me?.signedUp}
        <HeaderGlobalAction iconDescription="Log out" tooltipAlignment="end" icon={Logout} on:click={logout} />
      {/if}
    </HeaderUtilities>
  </Header>

  <main>
    {#if doc}
      <Doc title={doc} />
    {:else if state === 'loading'}
      <div class="page"><InlineLoading description="Logging you in…" /></div>
    {:else if state === 'error'}
      <div class="page"><InlineNotification kind="error" lowContrast hideCloseButton title="Something went wrong" subtitle={error} /></div>
    {:else if me?.signedUp && projectId}
      <div class="page">
        {#if error}
          <InlineNotification kind="error" lowContrast hideCloseButton title="Couldn't open the project" subtitle={error} />
        {:else if project}
          <p>The editor comes next. <a href="/">Back to your projects</a></p>
        {/if}
      </div>
    {:else if me?.signedUp}
      <Projects name={me.user.name} {welcome} />
    {/if}
  </main>
{/if}

<style>
  main {
    padding-top: 48px;
  }
  .divider { flex: none; width: 1px; height: 20px; background: var(--divider); }
  .crumb {
    padding-left: 16px; font-size: 14px; color: var(--cds-text-secondary);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
</style>
