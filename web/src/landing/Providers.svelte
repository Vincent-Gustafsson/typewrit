<script lang="ts">
  import { Button } from 'carbon-components-svelte';
  import LogoGithub from 'carbon-icons-svelte/lib/LogoGithub.svelte';
  import UserIcon from 'carbon-icons-svelte/lib/User.svelte';
  import LogoGoogle from './LogoGoogle.svelte';
  import { config, loginWith, type Provider } from '../lib/auth';
  import { trackEvent } from '../lib/umami';

  let { kind = 'secondary', stacked = false, page, returnTo, onbefore }: { kind?: 'secondary' | 'tertiary'; stacked?: boolean; page: string; returnTo?: string; onbefore?: () => void } = $props();

  async function login(provider: Provider) {
    await Promise.race([trackEvent('login', { provider, page }), new Promise((r) => setTimeout(r, 300))]);
    onbefore?.();
    loginWith(provider, returnTo);
  }
</script>

<div class="providers" class:stacked>
  <Button {kind} icon={LogoGoogle} on:click={() => login('google')}>Continue with Google</Button>
  <Button {kind} icon={LogoGithub} on:click={() => login('github')}>Continue with GitHub</Button>
</div>
{#if $config.devLogin}
  <div class="dev"><Button kind="ghost" size="small" icon={UserIcon} on:click={() => login('dev')}>Continue as test user (dev only)</Button></div>
{/if}

<style>
  .providers { display: flex; flex-wrap: wrap; gap: 8px; }
  .stacked { flex-direction: column; align-items: stretch; max-width: 340px; }
  .stacked :global(.bx--btn) { max-width: none; width: 100%; }
  .dev { margin-top: 4px; }
  .dev :global(.bx--btn) { padding-left: 0; }
</style>
