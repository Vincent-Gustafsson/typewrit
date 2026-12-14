<script lang="ts">
  import { onDestroy } from 'svelte';
  import { page } from '$app/state';
  import { crumb, me, theme } from '../../../lib/session';
  import Project from '../../../project/Project.svelte';

  onDestroy(() => crumb.set(undefined));
</script>

{#if $me?.signedUp}
  {#key page.params.id}
    <Project id={page.params.id!} theme={$theme} user={$me.user} onproject={(p) => crumb.set(p && { name: p.name, type: p.type })}
      showTips={!$me.tipsSeen} ontipsdone={() => me.update((m) => (m?.signedUp ? { ...m, tipsSeen: true } : m))} />
  {/key}
{/if}
