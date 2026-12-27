import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Express (services/api) stays the API; Vite proxies to it in dev.
// VITE_BASE=/part-timers/ for GitHub Pages, / for Vercel/local.
export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react(), tailwindcss()],
  build: { rollupOptions: { input: ['index.html', 'account.html'] } },
  server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } },
});
