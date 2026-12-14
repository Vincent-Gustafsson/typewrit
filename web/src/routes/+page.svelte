<script lang="ts">
  import { me, theme, toggleTheme, welcome } from '../lib/session';
  import Projects from '../home/Projects.svelte';
  import LandingC from '../landing/LandingC.svelte';
</script>

{#if $me?.signedUp}
  <Projects user={$me.user} welcome={$welcome} />
{:else}
  <div class="landing-wrap"><LandingC theme={$theme} onToggleTheme={toggleTheme} /></div>
{/if}
