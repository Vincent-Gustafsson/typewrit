<script lang="ts">
  // Who has access, and the invite links. The owner makes a link per role (can edit / can view) that anyone can
  // open: after logging in they join with that role. The owner changes roles and removes people; others can leave.
  import { Modal, Button, ContainedList, ContainedListItem, UserAvatar, Tag, InlineNotification, Dropdown, CopyInput, OverflowMenu, OverflowMenuItem } from 'carbon-components-svelte';
  import LinkIcon from 'carbon-icons-svelte/lib/Link.svelte';
  import { api, json, type Invite, type Member, type Role, type Template } from '../lib/api';
  import { colorOf, initialsOf } from '../lib/people';

  export let open = false;
  export let projectId: string;
  export let projectName: string;
  export let me: { id: string; name: string };
  export let role: Role; // mine
  export let beforeTemplate: (() => Promise<void>) | undefined = undefined; // the open project sends its latest picture first
  export let online: Set<string> = new Set(); // user ids in the project right now
  export let onleft: () => void = () => {};

  const roleNames = { owner: 'Owner', editor: 'Can edit', viewer: 'Can view' } as const;
  const linkRoles = ['editor', 'viewer'] as const;
  $: owner = role === 'owner';

  let members: Member[] = [];
  let invites: Invite[] = [];
  let template: Template | null = null;
  let error = '';

  export async function refresh() {
    members = await api<Member[]>(`/projects/${projectId}/members`).catch(() => members);
    if (owner) {
      invites = await api<Invite[]>(`/projects/${projectId}/invites`).catch(() => invites);
      template = await api<Template | null>(`/projects/${projectId}/template`).catch(() => template);
    }
  }
  $: if (open) refresh();

  const url = (i: Invite) => `${location.origin}/join/${i.token}`;

  async function attempt(f: () => Promise<void>) {
    error = '';
    try {
      await f();
    } catch (e) {
      error = (e as Error).message;
    }
  }
  const makeLink = (r: Invite['role'], reset = false) =>
    attempt(async () => { invites = await api<Invite[]>(`/projects/${projectId}/invites`, json('POST', { role: r, reset })); });
  const templateUrl = (t: Template) => `${location.origin}/t/${t.token}`;
  // Making the snapshot can take a moment (the picture is made current first, which may wait for a compile)
  let templateBusy = false;
  const saveTemplate = (created: boolean) =>
    templateBusy ? Promise.resolve() : attempt(async () => {
      templateBusy = true;
      try {
        await beforeTemplate?.(); // the project's picture is up to date before the template copies it
        template = await api<Template>(`/projects/${projectId}/template`, { method: 'POST' });
        if (created) api('/events', json('POST', { events: [{ name: 'template.created' }] })).catch(() => {});
      } finally {
        templateBusy = false;
      }
    });
  const listings = [
    { id: 'none', text: 'Link only' },
    { id: 'named', text: 'In the library, with my name' },
    { id: 'anonymous', text: 'In the library, anonymously' },
  ];
  const setListing = (listing: Template['listing']) =>
    attempt(async () => {
      template = await api<Template>(`/projects/${projectId}/template/listing`, json('PUT', { listing }));
      api('/events', json('POST', { events: [{ name: 'template.listing', props: { listing } }] })).catch(() => {});
    });
  const turnOffTemplate = () =>
    attempt(async () => { await api(`/projects/${projectId}/template`, { method: 'DELETE' }); template = null; });
  const turnOff = (r: Invite['role']) =>
    attempt(async () => { invites = await api<Invite[]>(`/projects/${projectId}/invites/${r}`, { method: 'DELETE' }); });
  const setRole = (m: Member, r: Role) =>
    attempt(async () => { members = await api<Member[]>(`/projects/${projectId}/members/${m.id}`, json('PATCH', { role: r })); });
  const remove = (m: Member) =>
    attempt(async () => {
      await api(`/projects/${projectId}/members/${m.id}`, { method: 'DELETE' });
      if (m.id === me.id) return onleft();
      members = members.filter((x) => x.id !== m.id);
    });
</script>

<Modal bind:open passiveModal size="sm" modalHeading={`Share “${projectName}”`} on:close>
  {#if owner}
    <section class="links">
      <h3>Invite links</h3>
      <p class="hint">Anyone with a link can join after logging in. Send it to the people you write with. New link makes the old one stop working.</p>
      {#each linkRoles as r}
        {@const invite = invites.find((i) => i.role === r)}
        <div class="link-row">
          <span class="link-role">{roleNames[r]}</span>
          {#if invite}
            <div class="copy"><CopyInput hideLabel labelText="{roleNames[r]} link" value={url(invite)} size="sm" feedback="Link copied" iconDescription="Copy link" /></div>
            <OverflowMenu flipped size="sm" iconDescription="More">
              <OverflowMenuItem text="New link" on:click={() => makeLink(r, true)} />
              <OverflowMenuItem text="Turn off" on:click={() => turnOff(r)} />
            </OverflowMenu>
          {:else}
            <span class="off">Off</span>
            <Button kind="ghost" size="small" icon={LinkIcon} on:click={() => makeLink(r)}>Create link</Button>
          {/if}
        </div>
      {/each}
    </section>
    <section class="links">
      <h3>Template link</h3>
      <p class="hint">Anyone with the link gets their own copy of the project as it is now (anyone with the link can read it). Later changes don't show up until you choose Update template, which keeps the link.</p>
      <div class="link-row">
        {#if template}
          <div class="copy"><CopyInput hideLabel labelText="Template link" value={templateUrl(template)} size="sm" feedback="Link copied" iconDescription="Copy link" /></div>
          <OverflowMenu flipped size="sm" iconDescription="More">
            <OverflowMenuItem text={templateBusy ? 'Updating…' : 'Update template'} disabled={templateBusy} on:click={() => saveTemplate(false)} />
            <OverflowMenuItem text="Turn off" on:click={turnOffTemplate} />
          </OverflowMenu>
        {:else}
          <span class="off">Off</span>
          <Button kind="ghost" size="small" icon={LinkIcon} disabled={templateBusy} on:click={() => saveTemplate(true)}>{templateBusy ? 'Creating…' : 'Create template link'}</Button>
        {/if}
      </div>
      {#if template}
        <div class="listing">
          <Dropdown size="sm" labelText="Who can find it" selectedId={template.listing} items={listings}
            on:select={(e) => e.detail.selectedId !== template?.listing && setListing(e.detail.selectedId as Template['listing'])} />
          <p class="hint">In the library, every logged-in person can find it and see its name, with your name if you choose. People can report it.</p>
        </div>
      {/if}
      {#if template}<p class="hint">{#if templateBusy}Updating the template…{:else}Snapshot from {new Date(template.updatedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} · used {template.uses} {template.uses === 1 ? 'time' : 'times'}{/if}</p>{/if}
    </section>
  {/if}
  {#if error}<InlineNotification kind="error" lowContrast title="" subtitle={error} on:close={() => (error = '')} />{/if}

  <ContainedList labelText="People with access">
    {#each members as m (m.id)}
      <ContainedListItem>
        <div class="member">
          <UserAvatar size="md" name={m.name} initials={initialsOf(m.name)} backgroundColor={colorOf(m.id)}
            status={online.has(m.id) ? 'online' : 'offline'} />
          <div class="who">
            <strong>{m.name}{m.id === me.id ? ' (you)' : ''}</strong>
            <span>{online.has(m.id) ? 'Here now' : roleNames[m.role]}</span>
          </div>
          {#if owner && m.role !== 'owner'}
            <div class="role">
              <Dropdown size="sm" hideLabel labelText="Role" selectedId={m.role}
                items={[{ id: 'editor', text: 'Can edit' }, { id: 'viewer', text: 'Can view' }]}
                on:select={(e) => e.detail.selectedId !== m.role && setRole(m, e.detail.selectedId as Role)} />
            </div>
          {:else}
            <Tag size="sm" type={m.role === 'owner' ? 'purple' : 'gray'}>{roleNames[m.role]}</Tag>
          {/if}
          {#if m.role !== 'owner' && (owner || m.id === me.id)}
            <Button kind="ghost" size="small" on:click={() => remove(m)}>{m.id === me.id ? 'Leave' : 'Remove'}</Button>
          {/if}
        </div>
      </ContainedListItem>
    {/each}
  </ContainedList>
</Modal>

<style>
  .links { margin-bottom: 24px; }
  h3 { font-size: 14px; font-weight: 600; line-height: 18px; }
  .hint { margin: 4px 0 12px; font-size: 12px; color: var(--cds-text-secondary); }
  .link-row { display: flex; align-items: center; gap: 8px; min-height: 40px; }
  .link-role { flex: none; width: 72px; font-size: 14px; }
  .copy { flex: 1; min-width: 0; }
  .copy :global(.bx--form-item), .copy :global(.bx--text-input-wrapper) { width: 100%; }
  .listing { margin-top: 12px; }
  .listing .hint { margin: 4px 0 0; }
  .off { flex: 1; font-size: 14px; color: var(--cds-text-helper); }
  .member { display: flex; align-items: center; gap: 12px; }
  .who { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .who span { font-size: 12px; color: var(--cds-text-secondary); overflow: hidden; text-overflow: ellipsis; }
  .role { flex: none; width: 120px; }
</style>
