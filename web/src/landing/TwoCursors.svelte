<script lang="ts">
  // You and Ada typing in the same paragraph at the same time
  const before = 'Our measurements agree with the model';
  const yours = ', within 5 % over the whole range';
  const middle = '. The settling time is ';
  const adas = 'slightly longer than expected, see Figure 2';
  const after = '.';

  const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let you = $state(still ? yours.length : 0);
  let ada = $state(still ? adas.length : 0);

  $effect(() => {
    if (still) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const type = (get: () => number, set: (n: number) => void, length: number, wait: number) => {
      const step = () => {
        if (get() < length) {
          set(get() + 1);
          timers.push(setTimeout(step, 50 + Math.random() * 110));
        }
      };
      timers.push(setTimeout(step, wait));
    };
    const round = () => {
      you = 0;
      ada = 0;
      type(() => you, (n) => (you = n), yours.length, 600);
      type(() => ada, (n) => (ada = n), adas.length, 1500);
      timers.push(setTimeout(round, 11000));
    };
    round();
    return () => timers.forEach(clearTimeout);
  });
</script>

<p class="doc" aria-label="{before}{yours}{middle}{adas}{after}">
  <span aria-hidden="true">{before}<span class="mine">{yours.slice(0, you)}</span><span class="cursor you"></span>{middle}<span class="hers">{adas.slice(0, ada)}</span><span class="cursor ada"></span>{after}</span>
</p>

<style>
  .doc {
    padding: 32px 28px; border: 1px solid var(--cds-border-subtle-01, #e0e0e0); background: var(--cds-layer-01);
    font: 15px/2.8 'IBM Plex Mono', monospace; color: var(--cds-text-primary); min-height: 150px;
  }
  .cursor { position: relative; display: inline-block; width: 2px; height: 1.25em; margin: 0 -1px; vertical-align: text-bottom; }
  .cursor::after {
    position: absolute; left: -1px; top: -17px; padding: 0 5px; white-space: nowrap; pointer-events: none;
    font: 600 11px/16px 'IBM Plex Sans', sans-serif; color: #fff;
  }
  .you { background: #0f62fe; }
  .you::after { content: 'You'; background: #0f62fe; }
  .ada { background: #d02670; }
  .ada::after { content: 'Ada'; background: #d02670; }
  .mine { background: color-mix(in srgb, #0f62fe 10%, transparent); }
  .hers { background: color-mix(in srgb, #d02670 12%, transparent); }
</style>
