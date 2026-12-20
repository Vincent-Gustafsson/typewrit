<script lang="ts">
  // Who has access, and the invite link, laid out like Google Docs' Share dialog: the people first, then "General access"
  // (whether the link works, with its Copy link), and Done in the footer. The link only gives view access; the owner promotes people
  // to editor in the list (a viewer can ask). The template link is the last section.
  import { Modal, Button, ContainedList, ContainedListItem, UserAvatar, InlineNotification, Dropdown, OverflowMenu, OverflowMenuItem } from 'carbon-components-svelte';
  import Earth from 'carbon-icons-svelte/lib/Earth.svelte';
  import Locked from 'carbon-icons-svelte/lib/Locked.svelte';
  import Copy from 'carbon-icons-svelte/lib/Copy.svelte';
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
  const access = [{ id: 'off', text: 'Only people in this project' }, { id: 'link', text: 'Anyone with the link' }];
  $: owner = role === 'owner';

  let members: Member[] = [];
  let invites: Invite[] = [];
  let template: Template | null = null;
  let error = '';
  let copied = false;
  $: active = invites[0];

  export async function refresh() {
    members = await api<Member[]>(`/projects/${projectId}/members`).catch(() => members);
    if (owner) {
      invites = await api<Invite[]>(`/projects/${projectId}/invites`).catch(() => invites);
      template = await api<Template | null>(`/projects/${projectId}/template`).catch(() => template);
    }
  }
  $: if (open) refresh();

  const url = (i: Invite) => `${location.origin}/join/${i.token}`;
  async function copyLink() {
    if (!active) return;
    await navigator.clipboard.writeText(url(active)).catch(() => {});
    copied = true;
    setTimeout(() => (copied = false), 1500);
  }

  async function attempt(f: () => Promise<void>) {
    error = '';
    try {
      await f();
    } catch (e) {
      error = (e as Error).message;
    }
  }
  const makeLink = (reset = false) =>
    attempt(async () => { invites = await api<Invite[]>(`/projects/${projectId}/invites`, json('POST', { reset })); });
  const setAccess = (to: string) =>
    to === 'link' ? (active ? Promise.resolve() : makeLink()) : attempt(async () => { invites = await api<Invite[]>(`/projects/${projectId}/invites/viewer`, { method: 'DELETE' }); });

  let templateCopied = false;
  async function copyTemplate() {
    if (!template) return;
    await navigator.clipboard.writeText(`${location.origin}/t/${template.token}`).catch(() => {});
    templateCopied = true;
    setTimeout(() => (templateCopied = false), 1500);
  }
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
  const templateModes = [
    { id: 'off', text: 'Not a template' },
    { id: 'none', text: 'Anyone with the link' },
    { id: 'named', text: 'In the library, with my name' },
    { id: 'anonymous', text: 'In the library, anonymously' },
  ];
  // One dropdown for the whole template: off, link only, or listed in the library (turning it on makes the snapshot)
  async function setTemplateMode(to: string) {
    if (to === 'off') return template ? turnOffTemplate() : undefined;
    if (!template) await saveTemplate(true);
    if (template && template.listing !== to) await setListing(to as Template['listing']);
  }
  const setListing = (listing: Template['listing']) =>
    attempt(async () => {
      template = await api<Template>(`/projects/${projectId}/template/listing`, json('PUT', { listing }));
      api('/events', json('POST', { events: [{ name: 'template.listing', props: { listing } }] })).catch(() => {});
    });
  const turnOffTemplate = () =>
    attempt(async () => { await api(`/projects/${projectId}/template`, { method: 'DELETE' }); template = null; });

  const memberRoles = [{ id: 'editor', text: 'Can edit' }, { id: 'viewer', text: 'Can view' }, { id: 'remove', text: 'Remove access' }];
  const setRole = (m: Member, r: Role) =>
    attempt(async () => { members = await api<Member[]>(`/projects/${projectId}/members/${m.id}`, json('PATCH', { role: r })); });
  const remove = (m: Member) =>
    attempt(async () => {
      await api(`/projects/${projectId}/members/${m.id}`, { method: 'DELETE' });
      if (m.id === me.id) return onleft();
      members = members.filter((x) => x.id !== m.id);
    });
  const leave = () => {
    const mine = members.find((m) => m.id === me.id);
    if (mine) remove(mine);
  };
  const pickRole = async (m: Member, id: string) => {
    if (id === m.role) return;
    await (id === 'remove' ? remove(m) : setRole(m, id as Role));
    if (error) refresh(); // puts the dropdown back
  };
</script>

<Modal bind:open size="sm" class="share-modal" modalHeading={`Share “${projectName}”`}
  primaryButtonText="Done" secondaryButtonText={owner ? '' : 'Leave project'}
  on:submit={() => (open = false)} on:click:button--secondary={leave} on:close>
  {#if error}<InlineNotification kind="error" lowContrast title="" subtitle={error} on:close={() => (error = '')} />{/if}

  <h3>Collaborators</h3>
  <ContainedList labelText="" size="lg">
    {#each members as m (m.id)}
      <ContainedListItem>
        <div class="row">
          <UserAvatar size="md" name={m.name} initials={initialsOf(m.name)} backgroundColor={colorOf(m.id)}
            status={online.has(m.id) ? 'online' : 'offline'} />
          <div class="who">
            <strong>{m.name}{m.id === me.id ? ' (you)' : ''}</strong>
            <span class:asked={m.editRequested}>{m.editRequested ? 'Asked to edit' : online.has(m.id) ? 'Here now' : 'Away'}</span>
          </div>
          {#if owner && m.role !== 'owner'}
            <div class="pick">
              <Dropdown size="sm" type="inline" portalMenu={false} hideLabel labelText="Role" selectedId={m.role} items={memberRoles}
                on:select={(e) => pickRole(m, e.detail.selectedId)} let:item>
                <span class:danger={item.id === 'remove'}>{item.text}</span>
              </Dropdown>
            </div>
          {:else}
            <span class="role-text">{roleNames[m.role]}</span>
          {/if}
        </div>
      </ContainedListItem>
    {/each}
  </ContainedList>

  {#if owner}
    <h3>Access</h3>
    <div class="row card">
      <span class="icon">{#if active}<Earth size={20} />{:else}<Locked size={20} />{/if}</span>
      <div class="who">
        <Dropdown size="sm" type="inline" hideLabel labelText="Who can open the link" selectedId={active ? 'link' : 'off'} items={access}
          on:select={(e) => setAccess(e.detail.selectedId)} />
        <span>{active ? 'Anyone with the link can view. You choose who can edit.' : 'Nobody new can join until you turn the link on'}</span>
      </div>
      {#if active}
        <Button kind="ghost" size="small" on:click={copyLink}>{copied ? 'Link copied' : 'Copy link'}</Button>
        <OverflowMenu flipped size="sm" iconDescription="More">
          <OverflowMenuItem text="New link" on:click={() => makeLink(true)} />
        </OverflowMenu>
      {/if}
    </div>

    <h3>Template</h3>
    <div class="row card">
      <span class="icon"><Copy size={20} /></span>
      <div class="who">
        <Dropdown size="sm" type="inline" hideLabel labelText="Template" selectedId={template ? template.listing : 'off'} items={templateModes}
          disabled={templateBusy} on:select={(e) => setTemplateMode(e.detail.selectedId)} />
        <span>{#if templateBusy}{template ? 'Updating…' : 'Making the template…'}{:else if !template}Let others start from a copy of this project{:else}Snapshot {new Date(template.updatedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} · used {template.uses} {template.uses === 1 ? 'time' : 'times'}{/if}</span>
      </div>
      {#if template}
        <Button kind="ghost" size="small" on:click={copyTemplate}>{templateCopied ? 'Link copied' : 'Copy link'}</Button>
        <OverflowMenu flipped size="sm" iconDescription="More">
          <OverflowMenuItem text="Update template" disabled={templateBusy} on:click={() => saveTemplate(false)} />
        </OverflowMenu>
      {/if}
    </div>
    {#if template}
      <p class="hint">Anyone with the link can read the project as it was and get their own copy. Update template refreshes it and keeps the link. In the library, any logged-in person can find it and report it.</p>
    {/if}
  {/if}
</Modal>

<style>
  h3 { font-size: 14px; font-weight: 600; line-height: 18px; margin: 24px 0 8px; }
  h3:first-of-type { margin-top: 0; }
  .hint { margin: 8px 0 0; font-size: 12px; color: var(--cds-text-secondary); }
  .row { display: flex; align-items: center; gap: 12px; }
  .card { min-height: 56px; }
  .icon { flex: none; display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 50%; background: var(--cds-layer-accent); }
  .who { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .who span { font-size: 12px; color: var(--cds-text-secondary); overflow: hidden; text-overflow: ellipsis; }
  .pick { flex: none; display: flex; justify-content: flex-end; }
  .who :global(.bx--list-box__field) { padding-left: 0; }
  /* Inside the modal Carbon uses the next layer up for the menu; the other two menus render outside it, on the base layer. Match them. */
  .pick :global(.bx--list-box__menu) { left: auto; right: 0; margin-top: 4px; background-color: var(--cds-layer-01); }
  .pick :global(.bx--list-box__menu-item:hover) { background-color: var(--cds-layer-hover-01); }
  .pick :global(.bx--list-box__menu-item:not(:first-of-type) .bx--list-box__menu-item__option) { border-top-color: var(--cds-border-subtle-01); }
  /* Carbon gives the outlined secondary button a border and the filled one none, so they came out 2px apart */
  :global(.share-modal .bx--modal-footer .bx--btn) { box-sizing: border-box; height: 3rem; min-height: 3rem; }
  /* Test: Leave project as a solid button instead of an outline (delete these three lines to go back to the app's outline) */
  :global(.share-modal .bx--modal-footer .bx--btn--secondary) { background: var(--cds-layer-accent-01); box-shadow: none; }
  :global(.share-modal .bx--modal-footer .bx--btn--secondary:hover) { background: var(--cds-layer-accent-hover-01); }
  :global(.share-modal .bx--modal-footer .bx--btn--secondary:focus) { box-shadow: inset 0 0 0 2px var(--cds-focus); }
  .danger { color: var(--cds-text-error); }
  .who span.asked { color: var(--cds-text-primary); font-weight: 600; }
  .role-text { flex: none; font-size: 14px; color: var(--cds-text-secondary); padding-right: 40px; }
</style>
