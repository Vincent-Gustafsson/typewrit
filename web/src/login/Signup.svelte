<script lang="ts">
  import { Button, Checkbox, InlineNotification, TextInput } from 'carbon-components-svelte';
  import ArrowRight from 'carbon-icons-svelte/lib/ArrowRight.svelte';
  import { api, json, type Me } from '../lib/api';
  import AuthLayout from './AuthLayout.svelte';

  export let theme: 'g10' | 'g100';
  export let onToggleTheme: () => void;
  export let suggestedName: string;
  export let tosVersion: number;
  export let onDone: (me: Me) => void;

  let name = suggestedName;
  let accepted = false;
  let saving = false;
  let error = '';

  async function submit() {
    saving = true;
    error = '';
    try {
      onDone(await api<Me>('/signup', json('POST', { name, tosVersion })));
    } catch (e) {
      error = (e as Error).message;
      saving = false;
    }
  }
</script>

<AuthLayout {theme} {onToggleTheme}>
  <h2>Nice to meet you</h2>
  <p class="sub">One last thing before you start writing.</p>

  <form on:submit|preventDefault={submit}>
    <TextInput size="xl" labelText="Your name" helperText="Shown to people you share projects with" bind:value={name} maxlength={80} />
    <div>
      <Checkbox bind:checked={accepted} labelText="I accept the Terms of Service" />
      <p class="hint small">
        Read the <a href="/terms" target="_blank">Terms of Service</a>, and the
        <a href="/privacy" target="_blank">Privacy Policy</a> for how we handle your data.
      </p>
    </div>
    {#if error}
      <InlineNotification kind="error" lowContrast hideCloseButton title={error} />
    {/if}
    <Button type="submit" icon={ArrowRight} class="btn-main full" disabled={!name.trim() || !accepted || saving}>Start writing</Button>
  </form>
</AuthLayout>

<style>
  form { display: flex; flex-direction: column; gap: 24px; }
  .small { font-size: 12px; margin-top: 4px; }
</style>
