import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { createLogger, defineConfig } from 'vite';

// Backend dang khoi dong lai (node --watch) thi moi request /api deu loi ECONNREFUSED va Vite in ca stack
// trace cho tung request. Gom lai thanh mot dong, toi da moi 10 giay.
const BACKEND_DOWN = /ECONNREFUSED|ECONNRESET/;
const logger = createLogger();
const logError = logger.error;
let lastDownLog = 0;
logger.error = (msg, opts) => {
  if (msg.includes('http proxy error') && BACKEND_DOWN.test(msg)) {
    if (Date.now() - lastDownLog > 10000) {
      lastDownLog = Date.now();
      logger.warn('[proxy] backend http://localhost:3000 chua san sang (dang khoi dong lai?)', { timestamp: true });
    }
    return;
  }
  logError(msg, opts);
};

export default defineConfig(() => {
  return {
    customLogger: logger,
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      // Dev: gọi /api qua proxy để khỏi phải cấu hình CORS
      proxy: {
        '/api': 'http://localhost:3000',
        '/health': 'http://localhost:3000',
      },
    },
  };
});
