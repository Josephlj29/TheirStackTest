import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), '');
  const apiKey = env.THEIRSTACK_API_KEY ?? '';

  return {
    plugins: [react()],
    server: {
      port: 5180,
      proxy: {
        '/api': {
          target: 'https://api.theirstack.com',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ''),
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              if (apiKey) proxyReq.setHeader('Authorization', `Bearer ${apiKey}`);
            });
          },
        },
        '/__key-status': {
          target: 'http://localhost',
          bypass: (_req, res) => {
            res?.setHeader('Content-Type', 'application/json');
            res?.end(JSON.stringify({ configured: apiKey.length > 0 }));
            return false;
          },
        },
      },
    },
  };
});
