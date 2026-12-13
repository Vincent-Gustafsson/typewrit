<script lang="ts">
  // Placeholder page: shows that the web app, the API and Postgres are all connected.
  type Status = { api: string; version: string; postgres: string | null; error?: string };

  let status = $state<Status | null>(null);
  let failed = $state('');

  fetch('/api/status')
    .then((r) => r.json())
    .then((s: Status) => (status = s))
    .catch((e) => (failed = String(e)));
</script>

<main>
  <h1>typewrit</h1>
  <p class="motto">Writing reports can be fun</p>

  {#if failed}
    <p class="bad">API unreachable: {failed}</p>
  {:else if !status}
    <p>Checking…</p>
  {:else}
    <p>API ok · version {status.version}</p>
    {#if status.postgres}
      <p>Postgres {status.postgres} connected</p>
    {:else}
      <p class="bad">Postgres unreachable{status.error ? `: ${status.error}` : ''}</p>
    {/if}
  {/if}
</main>

<style>
  main { font-family: system-ui, sans-serif; max-width: 40rem; margin: 4rem auto; padding: 0 1rem; }
  .motto { font-size: 1.25rem; }
  .bad { color: #da1e28; }
</style>
