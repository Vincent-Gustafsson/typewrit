import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  plugins: [svelte()],
  server: {
    port: 5173, // published on the host as 8173 (5173 is in a range Windows reserves)
    proxy: {
      // In production the ingress sends /api to the server; in dev, Vite does
      '/api': 'http://server:3000',
    },
  },
});
