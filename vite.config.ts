import { defineConfig, loadEnv, type Plugin } from 'vite';
import { singleProviderPlugin } from './src/lib/batch/onePassProxy';
import { professionalData } from './src/lib/batch/profileOnePass';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { containsContactData, sanitizeEstado, sanitizeIntento, sanitizeRegistros, sanitizeResultado, toIntentoRpc, toResultadoRpc } from './src/lib/batch/wire';
import { redactContact, redactParams } from './src/lib/redact';
import { KEY_HEADER, USER_HEADER } from './src/lib/keys/constants';
import { pickKey, pickUser } from './src/lib/keys/server';

interface StorageConfig {
  url: string;
  key: string;
  schema: string;
  user: string;
}

/** TheirStack searches and profile enrichment of the catalog providers. */
const SEARCH_TYPES = ['jobs', 'companies'];
const PROFILE_TYPES = ['enrichlayer.persona', 'enrichlayer.empresa', 'crustdata.persona', 'crustdata.empresa', 'peopledatalabs.persona','lusha.persona'];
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

/** Days of lotes the list reaches back. */
const LOTE_DIAS = 180;

const asText = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

function loteItem(row: Record<string, unknown>) {
  return {
    idLote: Number(row.IdLoteEnriquecimiento),
    nombre: String(row.Nombre ?? ''),
    estado: String(row.CodigoEstado ?? ''),
    esSimulacion: row.EsSimulacion === true,
    registros: Number(row.RegistroCantidad ?? 0),
    fechaCreacion: String(row.FechaCreacion ?? ''),
    fechaInicio: asText(row.FechaInicio),
    fechaFin: asText(row.FechaFin),
  };
}

/** Reads one lote with its records, final results and attempts. */
async function readLote(cfg: StorageConfig, id: number) {
  const [head] = await callRpcRows(cfg, 'SP_LoteEnriquecimientoObtener', { p_idloteenriquecimiento: id });
  if (!head) return null;
  const [registros, resultados, intentos] = await Promise.all([
    callRpcRows(cfg, 'SP_LoteEnriquecimientoRegistroListar', { p_idloteenriquecimiento: id }),
    callRpcRows(cfg, 'SP_LoteEnriquecimientoResultadoListar', { p_idloteenriquecimiento: id }),
    callRpcRows(cfg, 'SP_LoteEnriquecimientoIntentoListar', { p_idloteenriquecimiento: id }),
  ]);
  return {
    lote: { ...loteItem(head), configuracion: parseJsonColumn(head.ConfiguracionJson) },
    registros: registros
      .map((r) => ({
        idRegistro: Number(r.IdLoteEnriquecimientoRegistro),
        idOportunidad: Number(r.IdOportunidad),
        idAlumno: numOrNull(r.IdAlumno),
        pais: asText(r.PaisCodigo),
        segmento: asText(r.Segmento),
        posicion: Number(r.Posicion),
        tieneCelular: r.TieneCelular === true,
        tieneEmail: r.TieneEmail === true,
        tieneNombre: r.TieneNombre === true,
        tieneEmpresa: r.TieneEmpresa === true,
      }))
      .sort((a, b) => a.posicion - b.posicion),
    resultados: resultados.map((r) => ({
      idRegistro: Number(r.IdLoteEnriquecimientoRegistro),
      proveedor: String(r.CodigoProveedor ?? ''),
      resultado: String(r.CodigoResultado ?? ''),
      metodo: asText(r.CodigoMetodo),
      confianza: numOrNull(r.Confianza),
      credito: Number(r.CreditoUsado ?? 0),
      idConsulta: numOrNull(r.IdConsulta),
      urlPerfil: asText(r.UrlPerfil),
      esRevisadoManual: r.EsRevisadoManual === true,
    })),
    intentos: intentos
      .map((r) => ({
        idIntento: Number(r.IdLoteEnriquecimientoIntento),
        idRegistro: Number(r.IdLoteEnriquecimientoRegistro),
        proveedor: String(r.CodigoProveedor ?? ''),
        metodo: String(r.CodigoMetodo ?? ''),
        resultado: String(r.CodigoResultado ?? ''),
        posicion: Number(r.Posicion ?? 0),
        candidatos: Number(r.CandidatoCantidad ?? 0),
        confianza: numOrNull(r.Confianza),
        credito: Number(r.CreditoUsado ?? 0),
        esCreditoEstimado: r.EsCreditoEstimado === true,
        duracionMs: numOrNull(r.DuracionMs),
        codigoHttp: numOrNull(r.CodigoHttp),
        errorTexto: asText(r.ErrorTexto),
        idConsulta: numOrNull(r.IdConsulta),
        urlPerfil: asText(r.UrlPerfil),
        fecha: String(r.FechaIntento ?? ''),
      }))
      .sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha) || a.posicion - b.posicion),
  };
}

/**
 * Routes of the lotes of profile enrichment: GET /__lote (list), GET /__lote/:id, POST /__lote (register),
 * POST /__lote/intento, /resultado and /estado. Only the Integra key, flags, country and segment are stored:
 * anything that looks like contact data is refused or masked here, whatever the client sent.
 */
async function handleLote(baseCfg: StorageConfig | null, req: IncomingMessage, res: ServerResponse) {
  if (!baseCfg) return sendJson(res, 503, { ok: false, error: 'not_configured' });
  // A valid tester name from the browser replaces the configured user for this call.
  const cfg: StorageConfig = { ...baseCfg, user: pickUser(req.headers[USER_HEADER], baseCfg.user) };
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (req.method === 'GET') {
    const idMatch = /^\/(\d+)$/.exec(path);
    try {
      if (path === '/') {
        const rows = await callRpcRows(cfg, 'SP_LoteEnriquecimientoListar', { p_fechadesde: new Date(Date.now() - LOTE_DIAS * 86_400_000).toISOString() });
        const items = rows.map(loteItem).sort((a, b) => Date.parse(b.fechaCreacion) - Date.parse(a.fechaCreacion));
        return sendJson(res, 200, { ok: true, items });
      }
      if (idMatch) {
        const detail = await readLote(cfg, Number(idMatch[1]));
        return detail ? sendJson(res, 200, { ok: true, ...detail }) : sendJson(res, 404, { ok: false, error: 'not_found' });
      }
      return sendJson(res, 404, { ok: false, error: 'not_found' });
    } catch (e) {
      console.error('[lote]', e instanceof Error ? e.message : e);
      return sendJson(res, 200, { ok: false, error: 'read_failed' });
    }
  }

  if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'method_not_allowed' });

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(await readBody(req));
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('not an object');
    body = parsed as Record<string, unknown>;
  } catch {
    return sendJson(res, 400, { ok: false, error: 'invalid_json' });
  }
  const invalid = () => sendJson(res, 400, { ok: false, error: 'invalid_input' });

  try {
    if (path === '/') {
      const nombre = typeof body.nombre === 'string' ? body.nombre.trim() : '';
      const registros = sanitizeRegistros(body.registros);
      const config = body.configuracion;
      if (nombre === '' || nombre.length > 80 || /[^\s@]+@[^\s@]+\.[^\s@]{2,}/.test(nombre)) return invalid();
      if (!registros || registros.length === 0 || typeof body.esSimulacion !== 'boolean') return invalid();
      if (typeof config !== 'object' || config === null || Array.isArray(config) || containsContactData(config)) return invalid();
      const rows = await callRpcRows(cfg, 'SP_LoteEnriquecimientoRegistrar', {
        p_nombre: nombre,
        p_essimulacion: body.esSimulacion,
        p_configuracionjson: config,
        p_registrosjson: registros,
        p_usuario: cfg.user,
      });
      const idLote = Number(rows[0]?.IdLoteEnriquecimiento);
      if (!Number.isFinite(idLote)) throw new Error('SP_LoteEnriquecimientoRegistrar returned no IdLoteEnriquecimiento');
      return sendJson(res, 200, {
        ok: true,
        idLote,
        registros: rows.map((r) => ({ idRegistro: Number(r.IdLoteEnriquecimientoRegistro), idOportunidad: Number(r.IdOportunidad), posicion: Number(r.Posicion) })),
      });
    }
    if (path === '/intento') {
      const clean = sanitizeIntento(body);
      if (!clean) return invalid();
      const row = await callRpc(cfg, 'SP_LoteEnriquecimientoIntentoRegistrar', toIntentoRpc(clean, cfg.user));
      return sendJson(res, 200, { ok: true, idIntento: Number(row.IdLoteEnriquecimientoIntento) });
    }
    if (path === '/resultado') {
      const clean = sanitizeResultado(body);
      if (!clean) return invalid();
      const row = await callRpc(cfg, 'SP_LoteEnriquecimientoResultadoRegistrar', toResultadoRpc(clean, cfg.user));
      return sendJson(res, 200, { ok: true, idResultado: Number(row.IdLoteEnriquecimientoResultado) });
    }
    if (path === '/estado') {
      const clean = sanitizeEstado(body);
      if (!clean) return invalid();
      await callRpc(cfg, 'SP_LoteEnriquecimientoEstadoActualizar', { p_idloteenriquecimiento: clean.idLote, p_codigoestado: clean.estado, p_usuario: cfg.user });
      return sendJson(res, 200, { ok: true });
    }
    return sendJson(res, 404, { ok: false, error: 'not_found' });
  } catch (e) {
    console.error('[lote]', e instanceof Error ? e.message : e);
    return sendJson(res, 200, { ok: false, error: 'save_failed' });
  }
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

      server.middlewares.use('/__lote', (req, res) => void handleLote(cfg, req, res));

      server.middlewares.use('/__guardar', async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
        if (!cfg) return sendJson(res, 503, { ok: false, error: 'not_configured' });
        const user = pickUser(req.headers[USER_HEADER], cfg.user);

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
          respuesta = payload.tipo==='peopledatalabs.persona' || payload.tipo==='lusha.persona' ? professionalData(payload.tipo==='lusha.persona'?'lusha':'peopledatalabs',payload.respuesta) : redactContact(payload.respuesta);
          if(payload.tipo==='peopledatalabs.persona'||payload.tipo==='lusha.persona') cuerpo={_operacion:payload.tipo==='lusha.persona'?'/v3/contacts/search':'/v5/person/enrich'};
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
            p_usuario: user,
          });
          const idConsulta = Number(registered.IdConsulta);
          if (!Number.isFinite(idConsulta)) throw new Error('SP_ConsultaRegistrar returned no IdConsulta');

          // These lookup types store only the professional snapshot; the legacy normalizer has no mapper for them.
          if(payload.tipo==='peopledatalabs.persona'||payload.tipo==='lusha.persona')return sendJson(res,200,{ok:true,idConsulta,esProcesada:false});
          try {
            const processed = await callRpc(cfg, 'SP_ConsultaProcesar', { p_idconsulta: idConsulta, p_usuario: user });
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
  const peopleKeys = {peopledatalabs:(env.PDL_API_KEY??'').trim(),lusha:(env.LUSHA_API_KEY??'').trim()};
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
    plugins: [react(), singleProviderPlugin(peopleKeys), storagePlugin(storage)],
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
            proxy.on('proxyReq', (proxyReq, req) => {
              // The tester's own key (if any) wins over the server's; it never travels on to the provider as a header.
              const key = pickKey(req.headers[KEY_HEADER], enrichLayerKey);
              proxyReq.removeHeader(KEY_HEADER);
              if (key) proxyReq.setHeader('Authorization', `Bearer ${key}`);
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
            proxy.on('proxyReq', (proxyReq, req) => {
              const key = pickKey(req.headers[KEY_HEADER], crustdataKey);
              proxyReq.removeHeader(KEY_HEADER);
              if (!key) return;
              proxyReq.setHeader('Authorization', `Bearer ${key}`);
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
            proxy.on('proxyReq', (proxyReq, req) => {
              const key = pickKey(req.headers[KEY_HEADER], apiKey);
              proxyReq.removeHeader(KEY_HEADER);
              if (key) proxyReq.setHeader('Authorization', `Bearer ${key}`);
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
                providers: { theirstack: apiKey.length > 0, enrichlayer: enrichLayerKey.length > 0, crustdata: crustdataKey.length > 0, peopledatalabs: !!peopleKeys.peopledatalabs,lusha: !!peopleKeys.lusha },
              }),
            );
            return false;
          },
        },
      },
    },
  };
});
