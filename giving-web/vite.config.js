import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command }) => ({
  // Built assets are served under /giving/ when the Express backend hosts
  // all three apps on one domain; dev stays at the root.
  base: command === 'build' ? '/giving/' : '/',
  plugins: [react()],
  server: {
    port: 5175,
    proxy: { '/api': 'http://localhost:5002' },
  },
}));
