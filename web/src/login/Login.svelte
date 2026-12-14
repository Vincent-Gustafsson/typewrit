<script lang="ts">
  import { Button, InlineNotification } from 'carbon-components-svelte';
  import LogoGithub from 'carbon-icons-svelte/lib/LogoGithub.svelte';
  import UserIcon from 'carbon-icons-svelte/lib/User.svelte';
  import { loginWith, config } from '../lib/auth';
  import AuthLayout from './AuthLayout.svelte';
  import LogoGoogle from './LogoGoogle.svelte';
  import LogoFacebook from './LogoFacebook.svelte';

  export let theme: 'g10' | 'g100';
  export let onToggleTheme: () => void;

  const dev = config.devLogin; // the fake provider: local dev and the trial cluster only

  // Just deleted your account
  const goodbye = !!sessionStorage.getItem('typewrit-goodbye');
  sessionStorage.removeItem('typewrit-goodbye');
</script>

<AuthLayout {theme} {onToggleTheme}>
  {#if goodbye}
    <InlineNotification kind="success" lowContrast title="Your account is deleted." subtitle="Everything is gone. Thanks for writing with us, and goodbye!" />
  {/if}
  <h2>Welcome</h2>
  <p class="sub">Log in or create your account in one click.</p>

  <div class="providers">
    <Button kind="tertiary" icon={LogoGoogle} class="full" on:click={() => loginWith('google')}>Continue with Google</Button>
    <Button kind="tertiary" icon={LogoGithub} class="full" on:click={() => loginWith('github')}>Continue with GitHub</Button>
    <Button kind="tertiary" icon={LogoFacebook} class="full" disabled title="Coming soon">Continue with Facebook</Button>
    {#if dev}
      <Button kind="ghost" icon={UserIcon} class="full" on:click={() => loginWith('dev')}>Continue as test user (dev only)</Button>
    {/if}
  </div>

  <p class="hint"><a href="/terms">Terms of Service</a> · <a href="/privacy">Privacy Policy</a></p>
</AuthLayout>

<style>
  .providers { display: flex; flex-direction: column; gap: 8px; }
  .providers :global(.bx--btn:disabled svg) { filter: grayscale(1); opacity: 0.5; }
</style>
