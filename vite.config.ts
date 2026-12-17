import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import path from 'node:path';

const r = (p: string) => path.resolve(import.meta.dirname, p);

// The whole front end compiles to ONE file: dist/index.html (HTML + CSS + JS inlined). Images stay as files.
export default defineConfig({
  root: r('web'),
  base: './',
  publicDir: r('public'),
  plugins: [react(), tailwind(), viteSingleFile()],
  resolve: {
    alias: [
      { find: /^next\/link$/, replacement: r('web/shims/link.tsx') },
      { find: /^next\/navigation$/, replacement: r('web/shims/navigation.tsx') },
      { find: /^@\//, replacement: r('src') + '/' },
    ],
  },
  envDir: import.meta.dirname,
  build: { outDir: r('dist'), emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 4000 },
});
