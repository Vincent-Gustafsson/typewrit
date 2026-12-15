<script lang="ts">
  import { me, theme, toggleTheme, welcome } from '../lib/session';
  import Projects from '../home/Projects.svelte';
  import Landing from '../landing/Landing.svelte';
</script>

{#if $me?.signedUp}
  <Projects user={$me.user} welcome={$welcome} />
{:else}
  <div class="landing-wrap"><Landing theme={$theme} onToggleTheme={toggleTheme} /></div>
{/if}
