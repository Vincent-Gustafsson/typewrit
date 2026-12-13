import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  plugins: [svelte()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://server:3000',
      // changeOrigin off: Keycloak builds its URLs and the token's iss from the Host header
      '/realms': { target: 'http://keycloak:8080', changeOrigin: false },
      '/resources': { target: 'http://keycloak:8080', changeOrigin: false },
    },
  },
});
