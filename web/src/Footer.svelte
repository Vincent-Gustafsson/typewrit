<script lang="ts">
  import LogoGlyph from './lib/LogoGlyph.svelte';
  import { legal } from './lib/legal';

  const year = new Date().getFullYear();
</script>

<footer>
  <div class="inner">
    <nav class="cols" aria-label="Footer">
      <div>
        <h3>Legal</h3>
        <ul>
          <li><a href="/terms">Terms of Service</a></li>
          <li><a href="/privacy">Privacy Policy</a></li>
          <li><a href="/privacy#cookies">Cookies</a></li>
        </ul>
      </div>
      <div>
        <h3>Contact</h3>
        <ul>
          <li><a href="mailto:{legal.contactEmail}">{legal.contactEmail}</a></li>
        </ul>
      </div>
      <div class="about">
        <h3>About</h3>
        <p>typewrit is a free online editor for <strong>LaTeX, Typst and Markdown</strong>, with a live preview and writing together.</p>
        <p class="faq"><a href="/faq">FAQ</a></p>
      </div>
    </nav>
    <div class="mark-col">
      <span class="logo mark" aria-hidden="true"><LogoGlyph /></span>
      <p>Copyright © {year} typewrit</p>
    </div>
  </div>
</footer>

<style>
  footer { border-top: 1px solid var(--cds-border-subtle-01); color: var(--cds-text-secondary); font-size: 14px; line-height: 1.5; }
  .inner { display: flex; justify-content: space-between; gap: 48px; max-width: 1280px; margin: 0 auto; padding: 40px 48px 48px; }
  .cols { display: flex; flex-wrap: wrap; gap: 24px 64px; }
  h3 { margin-bottom: 8px; font-size: 12px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--cds-text-primary); }
  ul { list-style: none; display: grid; gap: 4px; }
  a { color: inherit; text-decoration: none; }
  a:hover { color: var(--cds-text-primary); text-decoration: underline; }
  .about { max-width: 260px; }
  .faq { margin-top: 8px; }
  .about strong { font-weight: 600; color: var(--cds-text-primary); }
  .mark-col { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 12px; flex: none; font-size: 12px; }
  .mark { width: 56px; height: 56px; }
  @media (max-width: 900px) {
    .inner { flex-direction: column; padding: 32px 20px 40px; }
    .mark-col { align-items: flex-start; }
  }
</style>
