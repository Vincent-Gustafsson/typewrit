<script lang="ts">
  import { InlineNotification, Link } from 'carbon-components-svelte';
  import ArrowLeft from 'carbon-icons-svelte/lib/ArrowLeft.svelte';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { api } from '../../../lib/api';
  import { me } from '../../../lib/session';
  import Loading from '../../../project/Loading.svelte';

  // Join after login and sign-up, then open the project
  let error = $state('');
  let started = false;
  $effect(() => {
    if (!$me?.signedUp || started) return;
    started = true;
    api<{ projectId: string }>(`/invites/${page.params.token}`, { method: 'POST' }).then(
      ({ projectId }) => goto(`/p/${projectId}`, { replace: true }),
      (e) => (error = (e as Error).message),
    );
  });
</script>

{#if error}
  <div class="narrow-page">
    <InlineNotification kind="info" lowContrast hideCloseButton title="Can't join" subtitle={error} />
    <Link href="/" icon={ArrowLeft}>All projects</Link>
  </div>
{:else}
  <Loading text="Joining the project…" handoff />
{/if}
