<script lang="ts">
  import { Theme, Header, HeaderUtilities, HeaderGlobalAction, InlineLoading, InlineNotification } from 'carbon-components-svelte';
  import Logout from 'carbon-icons-svelte/lib/Logout.svelte';
  import Light from 'carbon-icons-svelte/lib/Light.svelte';
  import Asleep from 'carbon-icons-svelte/lib/Asleep.svelte';
  import { currentUser, logout } from './lib/auth';
  import { api, type Me } from './lib/api';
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

  if (!doc) {
    currentUser()
      .then(async (user) => {
        if (!user) return (state = 'out');
        me = await api<Me>('/me');
        state = 'in';
      })
      .catch((e) => {
        error = String(e);
        state = 'error';
      });
  }

  $: inApp = !!doc || state === 'error' || (state === 'loading' && slow) || !!me?.signedUp;
</script>

<Theme {theme} />

{#if state === 'out'}
  <Login {theme} onToggleTheme={toggleTheme} />
{:else if me && !me.signedUp}
  <Signup {theme} onToggleTheme={toggleTheme} suggestedName={me.suggestedName} tosVersion={me.tosVersion} onDone={(m) => (me = m)} />
{:else if inApp}
  <Header href="/">
    <svelte:fragment slot="platform"><span class="logo" aria-hidden="true">∂</span>typewrit</svelte:fragment>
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
    {:else if me?.signedUp}
      <div class="page">
        <h1>Welcome, {me.user.name}</h1>
        <p class="sub">Writing reports can be fun. Your projects will be here soon.</p>
      </div>
    {/if}
  </main>
{/if}

<style>
  main {
    padding-top: 48px;
  }
</style>
