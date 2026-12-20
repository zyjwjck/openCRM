import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    // The sandboxed node-safe-delete shim times out when Vite empties `dist/`
    // itself (ETIMEDOUT in emptyDir). Clean the directory outside the build.
    emptyOutDir: false,
  },
  server: {
    // New frontend uses 5174 during dual-stack development; legacy stays on 5173.
    port: 5174,
    strictPort: true,
    // Playwright writes report/result files here during visual runs; watching them
    // causes EBUSY watcher crashes. Exclude from Vite's file watcher.
    watch: {
      // Playwright writes traces/reports into the project directory during the
      // visual runs. Watching them makes Vite reload the page in the middle
      // of a comparison (and eventually crash the watcher), so every artifact
      // directory has to be excluded.
      ignored: [
        '**/test-results*/**',
        '**/playwright-report/**',
        '**/.pw-logs/**',
        '**/dist/**',
      ],
    },
    proxy: {
      '/api': {
        target: 'http://localhost:8099',
        changeOrigin: true,
        secure: false,
      },
      '/nanobot-api': {
        target: 'http://127.0.0.1:8765',
        changeOrigin: true,
        secure: false,
        rewrite: (p) => p.replace(/^\/nanobot-api/, ''),
      },
      '/nanobot-ws': {
        target: 'ws://127.0.0.1:8765',
        changeOrigin: true,
        secure: false,
        ws: true,
        rewrite: (p) => p.replace(/^\/nanobot-ws/, '') || '/',
      },
    },
  },
});
