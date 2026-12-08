import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Em desenvolvimento, /api vai para a API local (sem CORS, como no app atual).
    proxy: {
      '/api': 'http://localhost:3001',
    },
  },
});
