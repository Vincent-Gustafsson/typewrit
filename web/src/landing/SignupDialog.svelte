<script lang="ts">
  // The first login of a new account, on top of the landing page: a display name and the Terms. Can't be closed, only left (Cancel logs out).
  import { Checkbox, InlineNotification, Modal, TextInput } from 'carbon-components-svelte';
  import { api, json, type Me } from '../lib/api';
  import { logout } from '../lib/auth';

  let { suggestedName, returning = false, tosVersion, onDone }: { suggestedName: string; returning?: boolean; tosVersion: number; onDone: (me: Me) => void } = $props();

  let name = $state(suggestedName);
  let accepted = $state(false);
  let saving = $state(false);
  let error = $state('');

  async function submit() {
    if (!name.trim() || !accepted || saving) return;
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

<Modal open class="signup" modalHeading={returning ? "We updated our Terms" : "Nice to meet you"} primaryButtonText="Start writing" secondaryButtonText="Cancel"
  primaryButtonDisabled={!name.trim() || !accepted || saving} preventCloseOnClickOutside
  on:close={(e) => e.preventDefault()} on:click:button--secondary={logout} on:submit={submit}>
  <p class="intro">{returning ? "Please accept the updated Terms to keep writing. Your projects are untouched." : "One last thing before you start writing."}</p>
  <form onsubmit={(e) => (e.preventDefault(), submit())}>
    <TextInput size="xl" labelText="Your name" helperText="Shown to people you share projects with" bind:value={name} maxlength={80} />
    <div>
      <Checkbox bind:checked={accepted} labelText="I accept the Terms of Service" />
      <p class="small">
        Read the <a href="/terms" target="_blank">Terms of Service</a>, and the
        <a href="/privacy" target="_blank">Privacy Policy</a> for how we handle your data.
      </p>
    </div>
    {#if error}<InlineNotification kind="error" lowContrast hideCloseButton title={error} />{/if}
  </form>
</Modal>

<style>
  .intro { margin-bottom: 24px; color: var(--cds-text-secondary); }
  form { display: flex; flex-direction: column; gap: 24px; }
  .small { font-size: 12px; margin-top: 4px; color: var(--cds-text-secondary); }
  :global(.signup .bx--modal-close) { display: none; }
</style>
