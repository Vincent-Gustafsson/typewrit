import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  plugins: [svelte()],
  resolve: {
    alias: {
      // y-monaco's import path is outside monaco-editor 0.58's "exports"; same module as 'monaco-editor'
      'monaco-editor/esm/vs/editor/editor.api.js': 'monaco-editor/editor/editor.api.js',
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://server:3000',
      '/collab': { target: 'ws://server:3001', ws: true },
      // changeOrigin off: Keycloak builds its URLs and the token's iss from the Host header
      '/realms': { target: 'http://keycloak:8080', changeOrigin: false },
      '/resources': { target: 'http://keycloak:8080', changeOrigin: false },
    },
  },
});
