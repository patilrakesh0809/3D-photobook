import { defineConfig } from 'vite';
// Relative base works on Netlify root AND GitHub Pages project subpaths.
export default defineConfig({ base: './', build: { outDir: 'dist' } });
