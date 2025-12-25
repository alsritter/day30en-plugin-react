import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig(({ mode }) => ({
  build: {
    outDir: resolve(__dirname, '..', 'dist'),
    sourcemap: process.env.NODE_ENV === 'development',
    emptyOutDir: false,
    rollupOptions: {
      input: {
        background: resolve(__dirname, 'src/background/index.ts'),
      },
      output: {
        entryFileNames: '[name].js',
        format: 'iife',
        inlineDynamicImports: true,
      },
    },
  },
  publicDir: 'public',
  define: {
    'process.env.NODE_ENV': JSON.stringify(mode),
  },
}));
