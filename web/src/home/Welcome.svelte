<script lang="ts">
  import { onMount } from 'svelte';

  let { name, animate, ondone }: { name: string; animate: boolean; ondone?: () => void } = $props();

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let typed = $state(animate && !reduced ? 0 : name.length);
  let typing = $derived(typed < name.length);
  let finished = $state(false);

  onMount(() => {
    if (!animate || reduced) return ondone?.();
    const timers: ReturnType<typeof setTimeout>[] = [];
    let t = 562;
    for (let i = 1; i <= name.length; i++) {
      t += 48 + Math.random() * 60 + (name[i - 1] === ' ' ? 78 : 0);
      timers.push(setTimeout(() => (typed = i), t));
    }
    timers.push(setTimeout(() => (finished = true), t + 218));
    timers.push(setTimeout(() => ondone?.(), t + 562));
    return () => timers.forEach(clearTimeout);
  });
</script>

<h1 class:animate>
  <span class="hello">Welcome,</span>
  <span class="name-box">
    <span class="ghost" aria-hidden="true">{name}</span>
    <span class="name" class:finished>{name.slice(0, typed)}{#if animate && !finished}<span class="caret" class:blink={!typing}></span>{/if}</span>
  </span>
</h1>

<style>
  h1 { font-size: 32px; font-weight: 300; line-height: 40px; }
  .hello, .name-box { display: inline-block; }
  .name-box { position: relative; font-weight: 600; }
  .ghost { visibility: hidden; }

  .name {
    position: absolute; inset: 0; white-space: nowrap; text-align: left;
    background: linear-gradient(90deg, #78a9ff 0%, #be95ff 22%, #ff7eb6 40%, #78a9ff 70%, #be95ff 85%, #ff7eb6 100%) 0 0 / 250% 100%;
    -webkit-background-clip: text; background-clip: text; color: transparent;
  }
  :global(:root[theme="g10"]) .name {
    background-image: linear-gradient(90deg, #0f62fe 0%, #8a3ffc 22%, #d02670 40%, #0f62fe 70%, #8a3ffc 85%, #d02670 100%);
  }

  .caret {
    display: inline-block; width: .07em; height: .9em; margin-left: .06em; vertical-align: -.08em;
    background: var(--cds-focus);
  }
  .caret.blink { animation: blink .45s steps(1) infinite; }
  @keyframes blink { 50% { opacity: 0; } }

  .animate .hello { animation: rise .62s cubic-bezier(.2, .8, .2, 1) backwards; }
  .animate .name.finished {
    animation:
      pop .53s cubic-bezier(.3, 1.6, .5, 1),
      sweep 1.38s cubic-bezier(.3, .7, .2, 1);
  }
  @keyframes rise { from { opacity: 0; transform: translateY(.45em); filter: blur(10px); } }
  @keyframes pop { 50% { scale: 1.06; } }
  @keyframes sweep { from { background-position: 100% 0; } }
</style>
