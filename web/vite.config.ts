import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': { target: 'http://localhost:1443' },
      '/socket.io': { target: 'http://localhost:1443', ws: true },
    },
  },
  build: { outDir: 'dist', sourcemap: false, emptyOutDir: true },
});
