<script lang="ts">
  import { Button } from 'carbon-components-svelte';
  import Asleep from 'carbon-icons-svelte/lib/Asleep.svelte';
  import Light from 'carbon-icons-svelte/lib/Light.svelte';
  import SkewedApp from './SkewedApp.svelte';
  import LogoGlyph from '../lib/LogoGlyph.svelte';

  export let theme: 'g10' | 'g100';
  export let onToggleTheme: () => void;

  $: dark = theme === 'g100';
</script>

<div class="login">
  <section class="hero">
    <div class="brand"><span class="logo big" aria-hidden="true"><LogoGlyph /></span>typewrit</div>

    <div class="pitch">
      <h1>Writing reports can be <span class="gradient-text">fun.</span></h1>
      <p>LaTeX in the browser, a live PDF next to your source, and your lab partners typing alongside you.</p>
    </div>

    <SkewedApp {theme} />
  </section>

  <section class="panel">
    <div class="theme-toggle">
      <Button
        kind="ghost"
        iconDescription={dark ? 'Light theme' : 'Dark theme'}
        tooltipPosition="left"
        icon={dark ? Light : Asleep}
        on:click={onToggleTheme}
      />
    </div>
    <div class="form-wrap">
      <slot />
    </div>
  </section>
</div>

<style>
  .login { display: grid; grid-template-columns: minmax(0, 720px) minmax(440px, 1fr); min-height: 100vh; }

  .hero {
    display: flex; flex-direction: column; padding: 40px 64px; overflow: hidden;
    background: var(--cds-background); color: var(--cds-text-primary);
  }
  .brand { display: flex; align-items: center; gap: 12px; font-size: 20px; font-weight: 600; }
  .pitch { margin-top: 56px; }
  h1 { font-size: 56px; line-height: 64px; font-weight: 300; }
  .pitch p { margin-top: 20px; max-width: 520px; font-size: 18px; line-height: 28px; color: var(--cds-text-secondary); }
  .hero :global(.scene) { margin-top: 40px; }

  .panel {
    position: relative; display: flex; flex-direction: column; justify-content: center; align-items: center;
    padding: 64px 40px 40px; background: var(--cds-layer-01); color: var(--cds-text-primary);
  }
  .theme-toggle { position: absolute; top: 8px; right: 8px; }
  .theme-toggle :global(.bx--btn) { width: 48px; height: 48px; min-height: 48px; padding: 0; justify-content: center; align-items: center; }
  .form-wrap { width: 100%; max-width: 400px; display: flex; flex-direction: column; gap: 24px; }
  .form-wrap :global(h2) { font-size: 32px; line-height: 40px; font-weight: 400; }
  .form-wrap :global(.sub) { margin: -16px 0 8px; font-size: 16px; color: var(--cds-text-secondary); }
  .form-wrap :global(.full) { width: 100%; max-width: none; }
  .form-wrap :global(.bx--inline-notification) { max-width: none; margin: 0; }
  .form-wrap :global(.hint) { font-size: 14px; color: var(--cds-text-secondary); }
  .panel :global(.bx--text-input) { background: var(--cds-field-02); }
  .panel :global(.btn-main.bx--btn) { height: 56px; }

  @media (max-width: 1000px) {
    .login { grid-template-columns: 1fr; }
    .hero { display: none; }
  }
</style>
