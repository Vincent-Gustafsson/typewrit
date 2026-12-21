<script lang="ts">
  const ld = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'typewrit',
    url: 'https://typewrit.app/',
    description: 'An online editor for reports and papers. Write LaTeX, Typst or Markdown in your browser, see the result as you type, and write it together with your co-authors.',
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any (web browser)',
    browserRequirements: 'Requires JavaScript',
    inLanguage: 'en',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
    featureList: ['LaTeX, Typst and Markdown in one editor', 'Live preview', 'Real-time collaboration', 'Download as PDF or zip']
  }).replace(/</g, '\\u003c');
  // Landing page: big type, a lot of space, one small live example per point
  import { Button } from 'carbon-components-svelte';
  import Light from 'carbon-icons-svelte/lib/Light.svelte';
  import Asleep from 'carbon-icons-svelte/lib/Asleep.svelte';
  import Locked from 'carbon-icons-svelte/lib/Locked.svelte';
  import Checkmark from 'carbon-icons-svelte/lib/Checkmark.svelte';
  import LogoGlyph from '../lib/LogoGlyph.svelte';
  import { onMount } from 'svelte';
  import { InlineNotification } from 'carbon-components-svelte';
  import { takeGoodbye } from '../lib/auth';
  import Footer from '../Footer.svelte';
  import Providers from './Providers.svelte';
  import { trackEvent } from '../lib/umami';
  import TypingExample from './TypingExample.svelte';
  import TwoCursors from './TwoCursors.svelte';
  import 'katex/dist/katex.min.css'; // Computer Modern for the typeset examples

  let { theme, onToggleTheme }: { theme: string; onToggleTheme: () => void } = $props();
  const dark = $derived(theme === 'g100');
  let goodbye = $state(false);
  onMount(() => (goodbye = takeGoodbye()));
</script>

<svelte:head>
  <link rel="canonical" href="https://typewrit.app/" />
  <meta property="og:url" content="https://typewrit.app/" />
  {@html `<script type="application/ld+json">${ld}</script>`}
</svelte:head>

<div class="landing">
  <nav>
    <a class="brand" href="/"><span class="logo" aria-hidden="true"><LogoGlyph /></span>typewrit</a>
    <div class="right">
      <Button kind="ghost" iconDescription={dark ? 'Light theme' : 'Dark theme'} tooltipPosition="bottom" icon={dark ? Light : Asleep} on:click={onToggleTheme} />
      <Button kind="ghost" href="#start">Log in</Button>
    </div>
  </nav>

  <main>
    <section class="hero">
      {#if goodbye}
        <InlineNotification kind="success" lowContrast title="Your account is deleted." subtitle="Everything is gone. Thanks for writing with us, and goodbye!" />
      {/if}
      <h1>Writing reports can be <span class="gradient-text">fun.</span></h1>
      <div class="intro">
        <p class="pitch">An editor for reports and papers. Write LaTeX, Typst or Markdown in your browser, see the result as you type, and write it together with your co-authors.</p>
        <div id="start">
          <div class="try">
            <Button kind="primary" href="/try" on:click={() => trackEvent('try-editor')}>Try the editor</Button>
            <p>No account needed</p>
          </div>
          <Providers kind="tertiary" stacked page="c" />
        </div>
        <p class="fine">Free, no password needed. <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a></p>
      </div>
    </section>

    <section class="compare">
      <h2>Free is a feature.</h2>
      <p class="lead">Overleaf is great, and has been for years. Some of what it keeps behind a paid plan, we just give you.</p>
      <div class="scroll">
        <table>
          <caption class="sr">typewrit compared with Overleaf</caption>
          <thead>
            <tr>
              <th scope="col"><span class="sr">What</span></th>
              <th scope="col">typewrit<small>Free</small></th>
              <th scope="col">Overleaf<small>Free, or Student at $98/year</small></th>
            </tr>
          </thead>
          <tbody>
            <tr><th scope="row">Price</th><td class="yes"><Checkmark size={20} />Free</td><td>Free, or $98/year for the good bits</td></tr>
            <tr><th scope="row">Co-authors per project</th><td class="yes"><Checkmark size={20} />No limit</td><td class="paid"><Locked size={16} />1 on Free, 10 on Student</td></tr>
            <tr><th scope="row">Symbol palette</th><td class="yes"><Checkmark size={20} />Yes</td><td class="paid"><Locked size={16} />Student plan</td></tr>
            <tr><th scope="row">Formats</th><td class="yes"><Checkmark size={20} />LaTeX, Typst and Markdown</td><td>LaTeX</td></tr>
            <tr><th scope="row">Spelling and grammar</th><td class="yes"><Checkmark size={20} />English with grammar, plus French, German, Spanish and Swedish spelling, all checked in your browser</td><td>A spell checker; grammar suggestions through AI, 5 uses a day on Free, 10 on Student</td></tr>
            <tr><th scope="row">Comments</th><td class="yes"><Checkmark size={20} />Yes</td><td class="yes"><Checkmark size={20} />Yes</td></tr>
            <tr><th scope="row">Templates</th><td class="yes"><Checkmark size={20} />Yes, a small library that grows</td><td class="yes"><Checkmark size={20} />Yes, thousands</td></tr>
            <tr><th scope="row">Version history</th><td>On its way</td><td class="paid"><Locked size={16} />24 hours on Free, full on Student</td></tr>
          </tbody>
        </table>
      </div>
      <p class="note">Overleaf's plans and help pages as read on 21 December 2026 (the price on 20 December). Plans change, so check theirs too.</p>
    </section>

    <section class="row">
      <div class="text">
        <p class="num">01</p>
        <h2>Type on the left.<br />Read it on the right.</h2>
        <p>The preview follows every keystroke. No compile button to hunt for, nothing to install, and an error points at its line.</p>
      </div>
      <TypingExample />
    </section>

    <section class="row">
      <div class="text">
        <p class="num">02</p>
        <h2>Bring your<br />co-authors.</h2>
        <p>Share a link and write the same file at the same time, as editors or just reading along. You see each other's cursors, and nothing gets overwritten.</p>
      </div>
      <TwoCursors />
    </section>

    <section class="row">
      <div class="text">
        <p class="num">03</p>
        <h2>Three formats,<br />one editor.</h2>
        <p>Pick one when you start a project. The editor, the preview and sharing work the same for all three.</p>
      </div>
      <dl class="formats">
        <div><dt>LaTeX</dt><dd>The classic, and what most templates come in. Compiled on our server into a PDF.</dd></div>
        <div><dt>Typst</dt><dd>LaTeX quality with a source you can read. Compiled right in your browser.</dd></div>
        <div><dt>Markdown</dt><dd>For notes, journals and quick write-ups. The preview is a web page.</dd></div>
      </dl>
    </section>

    <section class="row">
      <div class="text">
        <p class="num">04</p>
        <h2>Yours to keep.</h2>
        <p>Download the PDF or the whole project whenever you like.</p>
      </div>
      <ul class="facts">
        <li>No ads.</li>
        <li>No tracking cookies.</li>
        <li>Download or delete your data at any time.</li>
      </ul>
    </section>

    <section class="end">
      <h2>Writing reports can be <span class="gradient-text">fun.</span></h2>
      <Providers kind="tertiary" page="c-end" />
    </section>
  </main>

  <Footer />
</div>

<style>
  .landing { min-height: 100vh; background: var(--cds-background); color: var(--cds-text-primary); }
  nav, main { max-width: 1280px; margin: 0 auto; padding-left: 48px; padding-right: 48px; }
  main { min-height: calc(100vh - 72px); }
  nav { display: flex; align-items: center; justify-content: space-between; height: 72px; padding-right: 32px; }
  .brand { display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 600; color: inherit; text-decoration: none; }
  .right { display: flex; align-items: center; gap: 4px; }
  .right :global(.bx--btn--ghost:not(.bx--btn--icon-only)) { color: var(--cds-text-primary); }

  .try { max-width: 340px; margin-bottom: 12px; }
  .try :global(.bx--btn) { max-width: none; width: 100%; }
  .try p { margin-top: 6px; font-size: 12px; color: var(--cds-text-helper); }
  .hero {
    display: grid; grid-template-columns: 1.3fr 1fr; gap: 64px; align-items: center;
    padding: 104px 0 96px; border-bottom: 1px solid var(--cds-border-subtle-01);
  }
  h1 { font-size: clamp(48px, 7.4vw, 96px); font-weight: 300; line-height: 1; letter-spacing: -.035em; }
  .pitch { margin-bottom: 28px; font-size: 18px; line-height: 1.55; color: var(--cds-text-secondary); }
  .fine { margin-top: 12px; font-size: 12px; color: var(--cds-text-secondary); }
  .fine a { color: inherit; }

  .row {
    display: grid; grid-template-columns: 1fr 1.3fr; gap: 64px; align-items: start;
    padding: 88px 0; border-bottom: 1px solid var(--cds-border-subtle-01);
  }
  .num { margin-bottom: 16px; font: 13px 'IBM Plex Mono', monospace; color: var(--cds-text-secondary); }
  h2 { font-size: 40px; font-weight: 300; line-height: 1.15; letter-spacing: -.02em; }
  .text p:not(.num) { max-width: 420px; margin-top: 16px; font-size: 16px; line-height: 1.6; color: var(--cds-text-secondary); }

  .compare { padding: 88px 0; border-bottom: 1px solid var(--cds-border-subtle-01); }
  .compare .lead { max-width: 560px; margin-top: 16px; font-size: 16px; line-height: 1.6; color: var(--cds-text-secondary); }
  .scroll { margin-top: 40px; overflow-x: auto; }
  table { width: 100%; min-width: 640px; border-collapse: collapse; font-size: 16px; }
  th, td { padding: 16px 20px 16px 0; text-align: left; vertical-align: top; border-bottom: 1px solid var(--cds-border-subtle-01); }
  thead th { padding-bottom: 12px; font-size: 24px; font-weight: 300; letter-spacing: -.01em; }
  thead th small { display: block; margin-top: 2px; font-size: 13px; font-weight: 400; letter-spacing: 0; color: var(--cds-text-secondary); }
  tbody th { width: 26%; font-weight: 400; color: var(--cds-text-secondary); }
  td { width: 37%; line-height: 1.45; }
  td :global(svg) { margin-right: 8px; vertical-align: -4px; }
  .yes :global(svg) { color: var(--cds-support-success, #24a148); }
  .paid { color: var(--cds-text-secondary); }
  .paid :global(svg) { vertical-align: -2px; }
  .note { margin-top: 16px; font-size: 12px; color: var(--cds-text-helper); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .formats { display: grid; gap: 28px; }
  .formats dt { font-size: 28px; font-weight: 300; letter-spacing: -.01em; }
  .formats dd { margin-top: 4px; font-size: 16px; line-height: 1.55; color: var(--cds-text-secondary); }
  .facts { list-style: none; display: grid; gap: 14px; font-size: 28px; font-weight: 300; letter-spacing: -.01em; }

  .end { display: flex; flex-direction: column; align-items: flex-start; gap: 36px; padding: 120px 0 96px; }
  .end h2 { font-size: clamp(40px, 5.6vw, 72px); letter-spacing: -.03em; }

  @media (max-width: 900px) {
    nav, main { padding-left: 20px; padding-right: 20px; }
    nav { padding-right: 8px; }
    .hero, .row { grid-template-columns: 1fr; gap: 32px; }
    .hero { padding: 56px 0; }
    .row, .compare { padding: 56px 0; }
    h2 { font-size: 32px; }
    .formats dt, .facts { font-size: 24px; }
  }
</style>
