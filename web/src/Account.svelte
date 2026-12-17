<script lang="ts">
  import { ProfileMenu, ProfileMenuHeader, ProfileMenuList, ProfileMenuItem, ProfileMenuDivider, UserAvatar, Modal, TextInput, InlineNotification } from 'carbon-components-svelte';
  import Download from 'carbon-icons-svelte/lib/Download.svelte';
  import TrashCan from 'carbon-icons-svelte/lib/TrashCan.svelte';
  import Logout from 'carbon-icons-svelte/lib/Logout.svelte';
  import { logout } from './lib/auth';
  import { api, json, type Project } from './lib/api';
  import { downloadMyData } from './lib/download';
  import { colorOf, initialsOf } from './lib/people';

  export let user: { id: string; name: string };

  let downloading = false;
  let error = '';
  async function download() {
    downloading = true;
    error = '';
    try { await downloadMyData(); } catch (e) { error = (e as Error).message; }
    downloading = false;
  }

  // Usage against the storage limits: read when the page loads and again on a click (at most every 15 s)
  let usage: { used: number; quota: number; projects: number; maxProjects: number } | undefined;
  let usageAt = 0;
  function refreshUsage() {
    if (Date.now() - usageAt < 15_000) return;
    usageAt = Date.now();
    api<typeof usage>('/me/storage').then((u) => (usage = u)).catch(() => {});
  }
  refreshUsage();
  const size = (bytes: number) => (bytes < 1024 ** 2 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${Math.round(bytes / 1024 ** 2)} MB`);
  $: percent = usage ? Math.min(100, Math.round((usage.used / usage.quota) * 100)) : 0;

  let deleting = false;
  let typed = '';
  let busy = false;
  let shared: Project[] = [];
  async function openDelete() {
    deleting = true;
    typed = '';
    error = '';
    shared = (await api<Project[]>('/projects').catch(() => [])).filter((p) => p.role === 'owner' && (p.members ?? 1) > 1);
  }
  const names = new Intl.ListFormat('en', { type: 'conjunction' });
  $: matches = typed.trim() === user.name.trim();
  async function remove() {
    if (!matches || busy) return;
    busy = true;
    try {
      await api('/me', json('DELETE', { name: typed }));
      sessionStorage.setItem('typewrit-goodbye', '1');
      location.assign('/');
    } catch (e) {
      error = (e as Error).message;
      busy = false;
    }
  }
</script>

<svelte:window on:click={refreshUsage} />

<ProfileMenu iconDescription="Account">
  <UserAvatar slot="avatar" size="sm" name={user.name} initials={initialsOf(user.name)} backgroundColor={colorOf(user.id)} />
  <ProfileMenuHeader name={user.name} class="account-header">
    <UserAvatar slot="avatar" size="lg" name={user.name} initials={initialsOf(user.name)} backgroundColor={colorOf(user.id)} />
  </ProfileMenuHeader>
  <ProfileMenuDivider />
  {#if usage}
    <div class="usage" class:full={percent >= 90}>
      <div class="usage-line"><span>Storage</span><span>{size(usage.used)} of {size(usage.quota)}</span></div>
      <div class="usage-bar" role="progressbar" aria-label="Storage used" aria-valuemin="0" aria-valuemax="100" aria-valuenow={percent}><div style="width: {percent}%"></div></div>
      <div class="usage-line small"><span>Projects you own</span><span>{usage.projects} of {usage.maxProjects}</span></div>
    </div>
    <ProfileMenuDivider />
  {/if}
  <ProfileMenuList>
    <ProfileMenuItem icon={Download} on:click={download}>{downloading ? 'Preparing your data…' : 'Download my data'}</ProfileMenuItem>
    <ProfileMenuItem icon={TrashCan} on:click={openDelete}>Delete my account</ProfileMenuItem>
    <ProfileMenuDivider />
    <ProfileMenuItem icon={Logout} on:click={logout}>Log out</ProfileMenuItem>
  </ProfileMenuList>
</ProfileMenu>

{#if error && !deleting}
  <div class="toast"><InlineNotification kind="error" lowContrast title="Couldn't download your data" subtitle={error} on:close={() => (error = '')} /></div>
{/if}

<Modal preventCloseOnClickOutside={false}
  danger
  open={deleting}
  modalHeading="Delete your account?"
  primaryButtonText={busy ? 'Deleting…' : 'Delete my account'}
  primaryButtonDisabled={!matches || busy}
  secondaryButtonText="Cancel"
  on:click:button--secondary={() => (deleting = false)}
  on:close={() => (deleting = false)}
  on:submit={remove}
>
  <p>
    This deletes your account, every project you own (with all their files), your place in projects others shared with
    you, and everything we logged about you. Your login is removed too. It can't be undone.
  </p>
  {#if shared.length}
    <div class="warn"><InlineNotification kind="warning" lowContrast hideCloseButton
      subtitle={`${names.format(shared.map((p) => `“${p.name}”`))} ${shared.length === 1 ? 'is' : 'are'} shared with others and will be deleted for them too.`} /></div>
  {/if}
  <p class="hint">Want a copy first? <button class="link" type="button" on:click={download}>Download my data</button></p>
  <TextInput labelText={`Type your name, ${user.name}, to confirm`} bind:value={typed} autocomplete="off"
    on:keydown={(e) => e.key === 'Enter' && remove()} />
  {#if error}<InlineNotification kind="error" lowContrast hideCloseButton title="Not deleted" subtitle={error} />{/if}
</Modal>

<style>
  p { margin-bottom: 16px; }
  .warn { margin-bottom: 16px; }
  .warn :global(.bx--inline-notification) { max-width: none; margin: 0; }
  :global(.account-header .bx--profile-menu__view) { display: none; }
  .hint { color: var(--cds-text-secondary); }
  .link { background: none; border: 0; padding: 0; font: inherit; color: var(--cds-link-primary); cursor: pointer; }
  .link:hover { text-decoration: underline; }
  .usage { padding: 8px 16px; font-size: 0.875rem; color: var(--cds-text-primary); }
  .usage-line { display: flex; justify-content: space-between; gap: 16px; }
  .usage-line.small { font-size: 0.75rem; color: var(--cds-text-secondary); }
  .usage-bar { height: 4px; margin: 6px 0 8px; background: var(--cds-layer-accent-01, #e0e0e0); }
  .usage-bar div { height: 100%; background: var(--cds-interactive, #0f62fe); }
  .usage.full .usage-bar div { background: var(--cds-support-error, #da1e28); }
  .toast { position: fixed; top: 56px; right: 8px; z-index: 9000; }
</style>
