
import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  base: './',
  build: {
    outDir: '../../dist/games/graph-clash',
    emptyOutDir: true
  }
});
