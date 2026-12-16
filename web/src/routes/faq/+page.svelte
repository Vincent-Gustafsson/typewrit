<script lang="ts">
  import Doc from '../../Doc.svelte';
  import { faq } from '../../lib/faq';
  import { legal } from '../../lib/legal';

  const ld = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }))
  }).replace(/</g, '\\u003c');
</script>

<svelte:head>
  {@html `<script type="application/ld+json">${ld}</script>`}
</svelte:head>

<Doc
  title="Frequently asked questions"
  path="/faq"
  description="Answers about typewrit, a free online editor for LaTeX, Typst and Markdown with a live preview and real-time collaboration."
  updated={false}
>
  <p class="lead">Short answers about what typewrit is and how it works. Something missing? Write to us at <a href="mailto:{legal.contactEmail}">{legal.contactEmail}</a>.</p>

  {#each faq as { q, a }}
    <h2>{q}</h2>
    <p>{a}</p>
  {/each}
</Doc>
