import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    outDir: resolve(__dirname, '../..', 'dist', 'content'),
    sourcemap: process.env.NODE_ENV === 'development',
    emptyOutDir: false,
    lib: {
      entry: resolve(__dirname, 'src/matches/all/index.ts'),
      name: 'ContentScript',
      fileName: 'all',
      formats: ['iife'],
    },
    rollupOptions: {
      output: {
        entryFileNames: 'all.iife.js',
      },
    },
  },
});
