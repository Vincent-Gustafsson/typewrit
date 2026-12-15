import { defineConfig } from 'vite';
import { sveltekit } from '@sveltejs/kit/vite';
import adapter from '@sveltejs/adapter-static';

export default defineConfig({
  plugins: [
    sveltekit({
      // Only the public pages are prerendered; every other route is client-only and served by the fallback
      adapter: adapter({ fallback: '200.html' }),
    }),
  ],
  // Source maps ship in the image (the server reads them to make browser error stacks readable); hidden = no link to them in the scripts
  build: { sourcemap: 'hidden' },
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
