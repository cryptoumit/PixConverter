import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  // GitHub Pages serves this project from /PixConverter/; keep local dev at /.
  base: process.env.GITHUB_ACTIONS === 'true' ? '/PixConverter/' : '/',
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['wasm-webp', '@discourse/gif'] },
  plugins: [react()],
});
