<script lang="ts">
  import { goto } from '$app/navigation';
  import { me, theme } from '../../lib/session';
  import Admin from '../../admin/Admin.svelte';

  $effect(() => {
    if ($me?.signedUp && !$me.admin) goto('/', { replaceState: true });
  });
</script>

{#if $me?.signedUp && $me.admin}
  <Admin theme={$theme} me={$me.user.id} />
{/if}
