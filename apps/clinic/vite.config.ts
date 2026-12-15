import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

// Dev/preview proxy the API so the browser sees a single origin (as in production behind nginx).
const backend = process.env.API_ORIGIN ?? 'http://127.0.0.1:8000';
const api = {
  '/api': { target: backend, changeOrigin: false },
  '/sanctum': { target: backend, changeOrigin: false },
};
// In production the patient app is served from /my on the same site. Locally it runs on its own
// port, so forward /my there; otherwise the online booking link (/my/book/<clinic>) shows "not found".
const patient = (port: number) => ({ '^/my(/|$)': { target: `http://localhost:${port}`, changeOrigin: false, ws: true } });

export default defineConfig({
  base: '/',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { port: 5173, strictPort: true, proxy: { ...api, ...patient(5175) } },
  preview: { port: 4173, strictPort: true, proxy: { ...api, ...patient(4175) } },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 600, // gzip budget is enforced separately (see docs/testing.md)
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router'],
          query: ['@tanstack/react-query'],
          charts: ['recharts'],
          forms: ['react-hook-form', 'zod', '@hookform/resolvers'],
        },
      },
    },
  },
});
