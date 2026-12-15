<script lang="ts">
  import { onMount } from 'svelte';
  import {
    Chart, BarController, BarElement, LineController, LineElement, PointElement, CategoryScale, LinearScale, Tooltip, Filler,
    type ChartConfiguration,
  } from 'chart.js';

  Chart.register(BarController, BarElement, LineController, LineElement, PointElement, CategoryScale, LinearScale, Tooltip, Filler);

  let { config, height = 260 }: { config: ChartConfiguration; height?: number } = $props();
  let canvas: HTMLCanvasElement;
  let chart: Chart | undefined;

  onMount(() => {
    chart = new Chart(canvas, config);
    return () => chart?.destroy();
  });

  // New data or colours: updated in place, so the 30 s refresh doesn't redraw the chart
  $effect(() => {
    if (!chart) return;
    chart.data = config.data;
    chart.options = config.options ?? {};
    chart.update('none');
  });
</script>

<div class="frame" style:height="{height}px"><canvas bind:this={canvas}></canvas></div>

<style>
  .frame { position: relative; width: 100%; }
</style>
