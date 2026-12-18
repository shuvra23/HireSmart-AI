import { defineConfig } from 'vite';

export default defineConfig({
  root: 'web',
  server: {
    proxy: {
      '/api': 'http://localhost:8000',
    },
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
});
