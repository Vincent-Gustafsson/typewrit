<script lang="ts">
  import { InlineNotification, Link } from 'carbon-components-svelte';
  import ArrowLeft from 'carbon-icons-svelte/lib/ArrowLeft.svelte';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { api, json } from '../../../lib/api';
  import { me } from '../../../lib/session';
  import Loading from '../../../project/Loading.svelte';

  // After login and sign-up: make a copy of the template as a new project, and open it asking for a name
  let error = $state('');
  let started = false;
  $effect(() => {
    if (!$me?.signedUp || started) return;
    started = true;
    api<{ projectId: string }>(`/templates/${page.params.token}/use`, { method: 'POST' }).then(
      ({ projectId }) => {
        api('/events', json('POST', { events: [{ name: 'template.used' }] })).catch(() => {});
        goto(`/p/${projectId}?name`, { replaceState: true });
      },
      (e) => (error = (e as Error).message),
    );
  });
</script>

{#if error}
  <div class="narrow-page">
    <InlineNotification kind="info" lowContrast hideCloseButton title="Can't use this template" subtitle={error} />
    <Link href="/" icon={ArrowLeft}>All projects</Link>
  </div>
{:else}
  <Loading text="Making your copy…" handoff />
{/if}
