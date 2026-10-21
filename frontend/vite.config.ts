import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
export default defineConfig({ root: fileURLToPath(new URL('.', import.meta.url)), envDir: fileURLToPath(new URL('../', import.meta.url)), cacheDir: fileURLToPath(new URL('../node_modules/.vite', import.meta.url)), plugins: [react()], server: { proxy: { '/api': 'http://127.0.0.1:3000' } }, build: { outDir: fileURLToPath(new URL('../dist/client', import.meta.url)), emptyOutDir: true } });
