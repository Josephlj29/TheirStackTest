import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { redactContact, redactParams } from './src/lib/redact';

interface StorageConfig {
  url: string;
  key: string;
  schema: string;
  user: string;
}

/** TheirStack searches and profile enrichment of the catalog providers. */
const SEARCH_TYPES = ['jobs', 'companies'];
const PROFILE_TYPES = ['enrichlayer.persona', 'enrichlayer.empresa', 'crustdata.persona', 'crustdata.empresa'];
const ALL_TYPES = [...SEARCH_TYPES, ...PROFILE_TYPES];

interface SavePayload {
  tipo: string;
  preset?: string | null;
  cuerpo?: unknown;
  respuesta: Record<string, unknown> | unknown[];
  duracionMs?: number | null;
  fechaEjecucion?: string;
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

/** Reads the whole request stream (raw API responses can weigh a few MB). */
async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  return Buffer.concat(chunks).toString('utf8');
}

/** Calls one PostgreSQL function through PostgREST. Parameter names must be lowercase. */
async function callRpcRows(cfg: StorageConfig, name: string, params: Record<string, unknown>): Promise<Record<string, unknown>[]> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'Content-Profile': cfg.schema,
    apikey: cfg.key,
  };
  // Legacy JWT keys also go in Authorization; new secret keys (sb_secret_...) must not.
  if (cfg.key.startsWith('eyJ')) headers.Authorization = `Bearer ${cfg.key}`;
  const res = await fetch(`${cfg.url}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(params) });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON body */
  }
  if (!res.ok) {
    const e = (json ?? {}) as { code?: string; message?: string };
    throw new Error(`${name} HTTP ${res.status}${e.code ? ` [${e.code}]` : ''}: ${e.message ?? text.slice(0, 300)}`);
  }
  if (Array.isArray(json)) return json as Record<string, unknown>[];
  return json ? [json as Record<string, unknown>] : [];
}

/** First row returned by the function (empty object when there is none). */
async function callRpc(cfg: StorageConfig, name: string, params: Record<string, unknown>) {
  return (await callRpcRows(cfg, name, params))[0] ?? {};
}

/** A JSON column may come back as text; returns the parsed value either way. */
function parseJsonColumn(value: unknown): unknown {
  if (typeof value !== 'string') return value ?? null;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function historyItem(row: Record<string, unknown>) {
  return {
    idConsulta: Number(row.IdConsulta),
    tipo: String(row.CodigoConsultaTipo ?? ''),
    proveedor: row.CodigoProveedor == null ? null : String(row.CodigoProveedor),
    preset: row.CodigoPreset == null ? null : String(row.CodigoPreset),
    fechaEjecucion: String(row.FechaEjecucion ?? ''),
    registros: Number(row.RegistroCantidad ?? 0),
    procesada: row.EsProcesada === true,
    cuerpo: parseJsonColumn(row.CuerpoSolicitud),
  };
}

/** Saves live answers to the test database and lists them back. The secret key never leaves this process. */
function storagePlugin(cfg: StorageConfig | null): Plugin {
  return {
    name: 'scraping-test-storage',
    configureServer(server) {
      // GET /__historial?tipo=&preset=&dias=&limite=  ·  GET /__historial/:id
      server.middlewares.use('/__historial', async (req, res) => {
        if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
        if (!cfg) return sendJson(res, 503, { ok: false, error: 'not_configured' });
        const url = new URL(req.url ?? '/', 'http://localhost');
        const idMatch = /^\/(\d+)\/?$/.exec(url.pathname);
        try {
          if (idMatch) {
            const rows = await callRpcRows(cfg, 'SP_ConsultaObtener', { p_idconsulta: Number(idMatch[1]) });
            const row = rows[0];
            if (!row) return sendJson(res, 404, { ok: false, error: 'not_found' });
            return sendJson(res, 200, {
              ok: true,
              item: { ...historyItem(row), respuesta: parseJsonColumn(row.RespuestaJson), duracionMs: row.DuracionMs == null ? null : Number(row.DuracionMs) },
            });
          }
          const tipo = url.searchParams.get('tipo') ?? '';
          const preset = url.searchParams.get('preset');
          const dias = Number(url.searchParams.get('dias') ?? 90);
          const limite = Number(url.searchParams.get('limite') ?? 20);
          if (!ALL_TYPES.includes(tipo) || (preset !== null && !/^[A-Za-z0-9_-]{1,20}$/.test(preset)) || !Number.isInteger(dias) || dias < 1 || dias > 3650) {
            return sendJson(res, 400, { ok: false, error: 'invalid_input' });
          }
          const rows = await callRpcRows(cfg, 'SP_ConsultaListar', {
            p_codigoconsultatipo: tipo,
            p_codigopreset: preset || null,
            p_fechadesde: new Date(Date.now() - dias * 86_400_000).toISOString(),
          });
          const items = rows
            .map(historyItem)
            .sort((a, b) => Date.parse(b.fechaEjecucion) - Date.parse(a.fechaEjecucion))
            .slice(0, Number.isInteger(limite) ? Math.min(Math.max(limite, 1), 100) : 20);
          return sendJson(res, 200, { ok: true, items });
        } catch (e) {
          console.error('[historial]', e instanceof Error ? e.message : e);
          return sendJson(res, 200, { ok: false, error: 'read_failed' });
        }
      });

      server.middlewares.use('/__guardar', async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
        if (!cfg) return sendJson(res, 503, { ok: false, error: 'not_configured' });

        let payload: SavePayload;
        try {
          payload = JSON.parse(await readBody(req)) as SavePayload;
        } catch {
          return sendJson(res, 400, { ok: false, error: 'invalid_json' });
        }
        const isProfile = !!payload && PROFILE_TYPES.includes(payload.tipo);
        const r = payload?.respuesta;
        // TheirStack answers are objects; profile enrichment of the catalog providers may also be a list.
        const validResponse = typeof r === 'object' && r !== null && (isProfile || !Array.isArray(r));
        if (!payload || !ALL_TYPES.includes(payload.tipo) || !validResponse) {
          return sendJson(res, 400, { ok: false, error: 'invalid_input' });
        }
        // Profiles never reach the database with personal contact data, even if a client forgot to remove it.
        let cuerpo: unknown = payload.cuerpo ?? {};
        let respuesta: unknown = payload.respuesta;
        if (isProfile) {
          respuesta = redactContact(payload.respuesta);
          if (typeof cuerpo === 'object' && cuerpo !== null && !Array.isArray(cuerpo)) cuerpo = redactParams(cuerpo as Record<string, unknown>);
        }

        try {
          const registered = await callRpc(cfg, 'SP_ConsultaRegistrar', {
            p_codigoconsultatipo: payload.tipo,
            p_codigopreset: payload.preset ?? null,
            p_cuerposolicitud: cuerpo,
            p_respuestajson: respuesta,
            p_duracionms: typeof payload.duracionMs === 'number' ? Math.round(payload.duracionMs) : null,
            p_fechaejecucion: payload.fechaEjecucion ?? new Date().toISOString(),
            p_usuario: cfg.user,
          });
          const idConsulta = Number(registered.IdConsulta);
          if (!Number.isFinite(idConsulta)) throw new Error('SP_ConsultaRegistrar returned no IdConsulta');

          try {
            const processed = await callRpc(cfg, 'SP_ConsultaProcesar', { p_idconsulta: idConsulta, p_usuario: cfg.user });
            const esProcesada = processed.EsProcesada === true;
            if (!esProcesada) console.error(`[guardar] consulta ${idConsulta} not processed: ${String(processed.ProcesamientoError ?? '')}`);
            return sendJson(res, 200, {
              ok: true,
              idConsulta,
              esProcesada,
              ofertaCantidad: Number(processed.OfertaCantidad ?? 0),
              empresaCantidad: Number(processed.EmpresaCantidad ?? 0),
              ...(esProcesada ? {} : { error: 'not_processed' }),
            });
          } catch (e) {
            // Raw row is stored; only the normalization step failed.
            console.error('[guardar]', e instanceof Error ? e.message : e);
            return sendJson(res, 200, { ok: true, idConsulta, esProcesada: false, ofertaCantidad: 0, empresaCantidad: 0, error: 'not_processed' });
          }
        } catch (e) {
          console.error('[guardar]', e instanceof Error ? e.message : e);
          return sendJson(res, 200, { ok: false, error: 'save_failed' });
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), '');
  const apiKey = env.THEIRSTACK_API_KEY ?? '';
  // loadEnv also reads process.env, so the key may come from .env or from the OS environment
  // (the EnrichLayer MCP reads the same variable name from the OS).
  const enrichLayerKey = (env.ENRICH_LAYER_API_KEY ?? '').trim();
  const crustdataKey = (env.CRUSTDATA_API_KEY ?? '').trim();

  const supabaseUrl = (env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const supabaseKey = (env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const storage: StorageConfig | null =
    supabaseUrl && supabaseKey
      ? {
          url: supabaseUrl,
          key: supabaseKey,
          schema: (env.SUPABASE_SCHEMA || 'scr').trim(),
          user: (env.REGISTRO_USUARIO || 'scraping.test').trim(),
        }
      : null;

  return {
    plugins: [react(), storagePlugin(storage)],
    server: {
      port: 5180,
      proxy: {
        // Provider proxies. Vite matches prefixes in declaration order, and '/api' would also
        // match '/api-enrichlayer', so every '/api-<provider>' entry must stay above '/api'.
        '/api-enrichlayer': {
          target: 'https://enrichlayer.com',
          changeOrigin: true,
          // v2 calls can take a while; the provider recommends a 90 s client timeout.
          timeout: 90_000,
          proxyTimeout: 90_000,
          rewrite: (path) => path.replace(/^\/api-enrichlayer/, ''),
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              if (enrichLayerKey) proxyReq.setHeader('Authorization', `Bearer ${enrichLayerKey}`);
            });
          },
        },
        '/api-crustdata': {
          target: 'https://api.crustdata.com',
          changeOrigin: true,
          timeout: 90_000,
          proxyTimeout: 90_000,
          rewrite: (path) => path.replace(/^\/api-crustdata/, ''),
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              if (!crustdataKey) return;
              proxyReq.setHeader('Authorization', `Bearer ${crustdataKey}`);
              // Crustdata requires the API version on every call (the balance endpoint fails without it).
              proxyReq.setHeader('x-api-version', '2025-11-01');
            });
          },
        },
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
            res?.end(
              JSON.stringify({
                // `configured` and `storageConfigured` are kept for compatibility.
                configured: apiKey.length > 0,
                storageConfigured: storage !== null,
                providers: { theirstack: apiKey.length > 0, enrichlayer: enrichLayerKey.length > 0, crustdata: crustdataKey.length > 0 },
              }),
            );
            return false;
          },
        },
      },
    },
  };
});
