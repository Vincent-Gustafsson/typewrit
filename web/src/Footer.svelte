<script lang="ts">
  import LogoGithub from 'carbon-icons-svelte/lib/LogoGithub.svelte';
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
        <h3>Support</h3>
        <ul>
          <li><a href="/faq">FAQ</a></li>
          <li><a href="mailto:{legal.contactEmail}">{legal.contactEmail}</a></li>
        </ul>
      </div>
      <div>
        <h3>Community</h3>
        <ul>
          <li><a href="https://github.com/Vincent-Gustafsson/typewrit" target="_blank" rel="noopener" class="gh"><LogoGithub size={16} aria-hidden="true" />GitHub</a></li>
        </ul>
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
  .gh { display: inline-flex; align-items: center; gap: 6px; }
  a:hover { color: var(--cds-text-primary); text-decoration: underline; }
  .mark-col { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 12px; flex: none; font-size: 12px; }
  .mark { width: 56px; height: 56px; }
  @media (max-width: 900px) {
    .inner { flex-direction: column; padding: 32px 20px 40px; }
    .mark-col { align-items: flex-start; }
  }
</style>
