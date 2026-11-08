import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Só no dev: aceita o túnel do cloudflared para abrir o painel no celular
    // (teste com WhatsApp real, docs/twilio-sandbox.md). Produção é servida pelo Caddy.
    allowedHosts: ['.trycloudflare.com'],
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    css: false,
  },
});
