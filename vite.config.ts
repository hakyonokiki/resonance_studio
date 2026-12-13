import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const allowedHosts = process.env.RESONANCE_ALLOWED_HOST ? [process.env.RESONANCE_ALLOWED_HOST] : [];

export default defineConfig({
  base: './',
  build: { assetsInlineLimit: 0 },
  plugins: [react()],
  server: { allowedHosts },
  preview: { allowedHosts },
});
