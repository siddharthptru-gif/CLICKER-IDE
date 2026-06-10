import { resolve } from 'node:path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin({ exclude: ['@clicker/shared'] })],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
          extensionHost: resolve(__dirname, 'src/main/extensionHost/host.ts'),
        },
      },
    },
    resolve: {
      alias: {
        '@clicker/shared': resolve(__dirname, '../../packages/shared/src/index.ts'),
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin({ exclude: ['@clicker/shared'] })],
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/preload/index.ts') },
      },
    },
    resolve: {
      alias: {
        '@clicker/shared': resolve(__dirname, '../../packages/shared/src/index.ts'),
      },
    },
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    plugins: [react()],
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src/renderer'),
        '@clicker/shared': resolve(__dirname, '../../packages/shared/src/index.ts'),
      },
    },
    build: {
      // Cap warning noise; Monaco is intentionally large but lazy-loaded per language.
      chunkSizeWarningLimit: 8000,
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/renderer/index.html') },
        output: {
          // Split heavy vendors so cold start hydrates the shell before they load (PRD §12).
          manualChunks(id: string) {
            if (id.includes('monaco-editor')) return 'monaco';
            if (id.includes('firebase')) return 'firebase';
            if (id.includes('@xterm')) return 'xterm';
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom') || id.includes('scheduler')) return 'react-vendor';
          },
        },
      },
    },
  },
});
