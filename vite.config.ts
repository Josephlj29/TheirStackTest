import { defineConfig, loadEnv } from 'vite';
import { providerRelayPlugin } from './server/dev';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), '');
  const apiKey = env.THEIRSTACK_API_KEY ?? '';
  // loadEnv also reads process.env, so the key may come from .env or from the OS environment
  // (the EnrichLayer MCP reads the same variable name from the OS).
  const enrichLayerKey = (env.ENRICH_LAYER_API_KEY ?? '').trim();
  const peopleKeys = {peopledatalabs:(env.PDL_API_KEY??'').trim(),lusha:(env.LUSHA_API_KEY??'').trim()};
  const crustdataKey = (env.CRUSTDATA_API_KEY ?? '').trim();

  return {
    plugins: [
      react(),
      providerRelayPlugin({ theirstack: apiKey.trim(), enrichlayer: enrichLayerKey, crustdata: crustdataKey, ...peopleKeys }),
    ],
    // Provider relay, /__people and /__key-status come from the shared handlers in server/ (the same code as the Vercel functions).
    // Saved results never reach the server: they live in the browser (src/lib/storage).
    server: { port: 5180 },
  };
});
