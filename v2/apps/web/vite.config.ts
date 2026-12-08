import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
// Caminho relativo (e não '@camprl/shared'): o arquivo de config é empacotado pelo Vite
// e não consegue importar o pacote em TypeScript pelo node_modules.
import { VIDEO_FRAME_ORIGINS } from '../../packages/shared/src/media';

/**
 * Content-Security-Policy do site, injetada só no build de produção (o modo
 * de desenvolvimento do Vite usa scripts inline). Bloqueia scripts de fora,
 * e iframes só dos players de vídeo aceitos.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob: https:",
  `frame-src ${VIDEO_FRAME_ORIGINS.join(' ')}`,
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'camprl-csp',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig({
  plugins: [react(), contentSecurityPolicy()],
  server: {
    port: 5173,
    // Em desenvolvimento, /api vai para a API local (sem CORS, como no app atual).
    proxy: {
      '/api': 'http://localhost:3001',
    },
  },
});
