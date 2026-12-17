import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actualizarEstado, guardarPerfil, listarLotes, obtenerLote, registrarIntento, registrarLote, registrarResultado } from '../../api/batch';
import { getHistory, listHistory } from '../../api/history';
import { saveSearch } from '../../api/theirstack';
import { defaultConfig } from '../batch/config';
import { BatchRecorder } from '../batch/recorder';
import { profileSaveHook } from '../batch/saveHook';
import { makeLead } from '../batch/testLead';
import { buildRegistrarPayload } from '../batch/wire';
import { MemoryBackend, type Backend } from './backend';
import { buildExport, buildLoteExport, clearAll, exportFileName, formatBytes, importExport, importMessage, storageStats } from './exchange';
import { flushLotes } from './lotes';
import { LocalStore, getStore, resetStore } from './store';
import { EXPORT_SCHEMA, type ExportFile } from './types';

const freshStore = () => resetStore(new LocalStore(async () => new MemoryBackend()));
beforeEach(freshStore);

const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;

const search = (over: Record<string, unknown> = {}) => ({
  tipo: 'jobs' as const,
  preset: 'p1',
  cuerpo: { job_title_or: ['analista'] },
  respuesta: { metadata: { total_results: 2 }, data: [{ id: 1 }, { id: 2 }] },
  duracionMs: 321,
  fechaEjecucion: new Date().toISOString(),
  ...over,
});

it('keeps search history and lots in the current page without touching legacy IndexedDB', async () => {
  const open = vi.fn(() => { throw new Error('Persistent storage must not be opened'); });
  const deleteDatabase = vi.fn();
  vi.stubGlobal('indexedDB', { open, deleteDatabase });
  try {
    resetStore();
    expect(await saveSearch(search())).toMatchObject({ ok: true, idConsulta: 1 });
    const batch = buildRegistrarPayload('Piloto', defaultConfig(), [makeLead()]);
    expect(await registrarLote(batch)).toMatchObject({ ok: true });
    expect(await listHistory({ tipo: 'jobs' })).toMatchObject({ status: 'ok', items: [{ idConsulta: 1 }] });
    expect(await listarLotes()).toMatchObject({ status: 'ok', items: [{ nombre: 'Piloto' }] });

    resetStore(); // A reload starts a new page store.
    expect(await listHistory({ tipo: 'jobs' })).toEqual({ status: 'ok', items: [] });
    expect(await listarLotes()).toEqual({ status: 'ok', items: [] });
    expect(open).not.toHaveBeenCalled();
    expect(deleteDatabase).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

describe('store on the memory backend', () => {
  it('hands out growing ids and reads, replaces and scans records newest first', async () => {
    const store = getStore();
    const a = await store.insert('consultas', (id) => ({ id, nota: 'a' }));
    const b = await store.insert('consultas', (id) => ({ id, nota: 'b' }));
    expect([a.id, b.id]).toEqual([1, 2]);
    expect((await store.get('consultas', 2))?.nota).toBe('b');
    expect(await store.get('consultas', 9)).toBeUndefined();
    await store.put('consultas', { id: 1, nota: 'cambiada' });
    expect((await store.get('consultas', 1))?.nota).toBe('cambiada');
    const seen: number[] = [];
    await store.scan('consultas', (r) => {
      seen.push(r.id);
    });
    expect(seen).toEqual([2, 1]);
    expect(await store.count('consultas')).toBe(2);
    expect(await store.count('lotes')).toBe(0);
  });

  it('stops a scan when the visitor says so, and keeps callers from sharing objects with the store', async () => {
    const store = getStore();
    const rec = await store.insert('lotes', (id) => ({ id, deep: { x: 1 } }));
    rec.deep = { x: 99 };
    expect((await store.get('lotes', 1))?.deep).toEqual({ x: 1 });
    await store.insert('lotes', (id) => ({ id }));
    let visited = 0;
    await store.scan('lotes', () => {
      visited++;
      return false;
    });
    expect(visited).toBe(1);
  });

  it('picks a higher id when another tab took the next one', async () => {
    const backend = new MemoryBackend();
    const store = new LocalStore(async () => backend);
    await store.insert('consultas', (id) => ({ id }));
    await backend.add('consultas', { id: 2 });
    const third = await store.insert('consultas', (id) => ({ id }));
    expect(third.id).toBe(3);
  });
});

describe('when IndexedDB does not work', () => {
  it('falls back to memory when it cannot be opened, and the app keeps saving', async () => {
    const store = new LocalStore(async () => {
      throw new Error('IndexedDB is not available');
    });
    resetStore(store);
    expect(await store.isVolatile()).toBe(true);
    const res = await saveSearch(search());
    expect(res).toMatchObject({ ok: true, idConsulta: 1 });
    expect((await getHistory(1)).status).toBe('ok');
  });

  it('moves to memory when an IndexedDB operation fails, and repeats the operation there', async () => {
    const broken = { kind: 'indexeddb', maxId: async () => 0, add: async () => { throw new DOMException('closed', 'InvalidStateError'); } } as unknown as Backend;
    const store = new LocalStore(async () => broken);
    resetStore(store);
    let notified = 0;
    store.subscribe(() => notified++);
    expect(await store.isVolatile()).toBe(false);
    const rec = await store.insert('consultas', (id) => ({ id }));
    expect(rec.id).toBe(1);
    expect(await store.isVolatile()).toBe(true);
    expect(notified).toBe(1);
  });

  it('reports a full disk as a failed save without discarding what is saved', async () => {
    const full = { kind: 'indexeddb', maxId: async () => 0, add: async () => { throw new DOMException('full', 'QuotaExceededError'); } } as unknown as Backend;
    const store = new LocalStore(async () => full);
    resetStore(store);
    expect(await saveSearch(search())).toMatchObject({ ok: false, error: 'save_failed' });
    expect(await store.isVolatile()).toBe(false);
  });
});

describe('consultas', () => {
  it('saves and reads a search with the shapes the history screens use', async () => {
    const res = await saveSearch(search({ creditos: 2 }));
    expect(res).toEqual({ ok: true, idConsulta: 1, esProcesada: true, ofertaCantidad: 2, empresaCantidad: 0 });
    const list = await listHistory({ tipo: 'jobs', preset: 'p1' });
    expect(list).toMatchObject({ status: 'ok', items: [{ idConsulta: 1, tipo: 'jobs', proveedor: 'theirstack', preset: 'p1', registros: 2, procesada: true, cuerpo: { job_title_or: ['analista'] } }] });
    const one = await getHistory(1);
    expect(one).toMatchObject({ status: 'ok', item: { idConsulta: 1, duracionMs: 321, respuesta: { data: [{ id: 1 }, { id: 2 }] } } });
    expect(await getHistory(77)).toEqual({ status: 'error' });
  });

  it('filters by type and preset, newest run first, and caps the list', async () => {
    await saveSearch(search({ fechaEjecucion: '2099-01-01T10:00:00.000Z' }));
    await saveSearch(search({ preset: 'p2', fechaEjecucion: '2099-01-03T10:00:00.000Z' }));
    await saveSearch(search({ tipo: 'companies', respuesta: { data: [{ name: 'X' }] } }));
    const all = await listHistory({ tipo: 'jobs' });
    expect(all.status === 'ok' && all.items.map((i) => i.idConsulta)).toEqual([2, 1]);
    const p1 = await listHistory({ tipo: 'jobs', preset: 'p1' });
    expect(p1.status === 'ok' && p1.items.map((i) => i.idConsulta)).toEqual([1]);
    const capped = await listHistory({ tipo: 'jobs', limite: 1 });
    expect(capped.status === 'ok' && capped.items).toHaveLength(1);
  });

  it('refuses a malformed save', async () => {
    expect(await saveSearch(search({ tipo: 'nada' }))).toEqual({ ok: false, error: 'invalid_input' });
    expect(await saveSearch(search({ respuesta: [1] }))).toEqual({ ok: false, error: 'invalid_input' });
    expect(await saveSearch(search({ respuesta: null }))).toEqual({ ok: false, error: 'invalid_input' });
  });
});

describe('privacy of what is saved', () => {
  const stored = async () => JSON.stringify(await buildExport());

  it('removes personal emails and phones from a catalog profile and from its request', async () => {
    await saveSearch({
      tipo: 'enrichlayer.persona',
      preset: null,
      cuerpo: { personal_email: 'ana@gmail.com', profile_url: 'https://www.linkedin.com/in/ana', _operacion: '/api/v2/profile' },
      respuesta: { full_name: 'Ana', personal_emails: ['ana@gmail.com'], personal_numbers: ['+51987654321'], experiences: [{ title: 'Analista' }] },
      duracionMs: 5,
      fechaEjecucion: '2026-01-01T00:00:00Z',
    });
    const text = await stored();
    expect(text).not.toMatch(EMAIL);
    expect(text).not.toContain('987654321');
    expect(text).toContain('Analista');
  });

  it('keeps only professional data of People Data Labs and Lusha', async () => {
    await saveSearch({
      tipo: 'peopledatalabs.persona',
      preset: null,
      cuerpo: { email: 'x@y.com', phone: '+51999888777' },
      respuesta: { full_name: 'Ana', job_title: 'Analista', work_email: 'ana@empresa.com', mobile_phone: '+51999888777' },
      duracionMs: 5,
      fechaEjecucion: '2026-01-01T00:00:00Z',
    });
    await saveSearch({
      tipo: 'lusha.persona',
      preset: null,
      cuerpo: { email: 'x@y.com' },
      respuesta: { firstName: 'Ana', jobTitle: { title: 'Analista' }, emailAddresses: [{ email: 'ana@empresa.com' }], phoneNumbers: [{ number: '+51999888777' }] },
      duracionMs: 5,
      fechaEjecucion: '2026-01-01T00:00:00Z',
    });
    const text = await stored();
    expect(text).not.toMatch(EMAIL);
    expect(text).not.toContain('999888777');
    expect(text).toContain('Analista');
    const doc = await buildExport();
    expect(doc.consultas.map((c) => c.cuerpo)).toEqual([{ _operacion: '/v5/person/enrich' }, { _operacion: '/v3/contacts/search' }]);
  });

  it('never stores the LinkedIn link a tester typed as input', async () => {
    const id = await profileSaveHook()({
      providerId: 'enrichlayer',
      idOportunidad: 1,
      method: 'linkedin',
      operationPath: '/api/v2/profile',
      saveType: 'enrichlayer.persona',
      params: { profile_url: 'https://www.linkedin.com/in/lo-que-escribio', use_cache: 'if-present' },
      profile: { full_name: 'Ana' },
      durationMs: 1,
    });
    expect(id).toBe(1);
    const text = await stored();
    expect(text).not.toContain('lo-que-escribio');
    expect(text).toContain('use_cache');
  });

  it('keeps contact data of leads out of a lote', async () => {
    const lead = makeLead({ idOportunidad: 7, phone: '+51987654321', email: 'juan@empresa.example', firstName: 'Zacarías', segment: 'juan@empresa.example' });
    const res = await registrarLote(buildRegistrarPayload('Piloto', defaultConfig(), [lead]));
    expect(res.ok).toBe(true);
    expect(JSON.stringify(await buildExport())).not.toMatch(/987654321|juan@|Zacar/);
    const bad = await registrarLote({ ...buildRegistrarPayload('Piloto', defaultConfig(), [lead]), nombre: 'mi lote juan@empresa.example' });
    expect(bad).toEqual({ ok: false, error: 'invalid_input' });
  });
});

describe('lote lifecycle', () => {
  const leads = [makeLead({ idOportunidad: 11 }), makeLead({ idOportunidad: 12, country: 'CO' })];

  it('registers, records attempts and outcomes, changes state, lists and reads back', async () => {
    const cfg = defaultConfig();
    cfg.mode = 'real';
    const created = await BatchRecorder.create('Prueba 1', cfg, leads, { registrarLote, registrarIntento, registrarResultado, actualizarEstado });
    if (created.status !== 'ok') throw new Error('not ok');
    const rec = created.recorder;
    expect(rec.idLote).toBe(1);

    rec.recordAttempt({ providerId: 'enrichlayer', idOportunidad: 12, method: 'email', result: 'no_encontrado', position: 2, candidateCount: 0, confidence: null, credits: 0, creditsEstimated: true, durationMs: 40, httpCode: 404, errorText: 'sin coincidencias de juan@x.com', idConsulta: null, profileUrl: null, at: '2026-01-01T00:00:01.000Z' });
    rec.recordAttempt({ providerId: 'enrichlayer', idOportunidad: 11, method: 'celular', result: 'encontrado', position: 1, candidateCount: 1, confidence: 0.9, credits: 3, creditsEstimated: false, durationMs: 90, httpCode: 200, errorText: null, idConsulta: 5, profileUrl: 'https://example.com/in/x', at: '2026-01-01T00:00:00.000Z' });
    rec.recordOutcome({ providerId: 'enrichlayer', idOportunidad: 11, result: 'requiere_revision', method: 'celular', confidence: 0.6, credits: 3, idConsulta: 5, profileUrl: null, profile: null, candidates: [], reason: null, manuallyReviewed: false });
    rec.recordOutcome({ providerId: 'enrichlayer', idOportunidad: 11, result: 'encontrado', method: 'celular', confidence: 0.9, credits: 3, idConsulta: 5, profileUrl: 'https://example.com/in/x', profile: null, candidates: [], reason: null, manuallyReviewed: true });
    rec.setState('completado');
    await rec.flush();
    expect(rec.failures).toBe(0);

    const list = await listarLotes();
    expect(list).toMatchObject({ status: 'ok', items: [{ idLote: 1, nombre: 'Prueba 1', estado: 'completado', esSimulacion: false, registros: 2 }] });
    if (list.status !== 'ok') throw new Error('not ok');
    expect(list.items[0].fechaInicio).toEqual(expect.any(String));
    expect(list.items[0].fechaFin).toEqual(expect.any(String));

    const one = await obtenerLote(1);
    if (one.status !== 'ok') throw new Error('not ok');
    const { lote, registros, resultados, intentos } = one.detalle;
    expect(lote).toMatchObject({ idLote: 1, nombre: 'Prueba 1', estado: 'completado', configuracion: { modo: 'real' } });
    expect(registros.map((r) => [r.posicion, r.idOportunidad, r.pais, r.tieneCelular])).toEqual([[1, 11, 'PE', true], [2, 12, 'CO', true]]);
    // The outcome of a lead replaces the earlier one for the same provider.
    expect(resultados).toHaveLength(1);
    expect(resultados[0]).toMatchObject({ proveedor: 'enrichlayer', resultado: 'encontrado', credito: 3, idConsulta: 5, esRevisadoManual: true });
    // Attempts come back in the order they were written.
    expect(intentos.map((i) => [i.idIntento, i.idRegistro === registros[0].idRegistro ? 11 : 12])).toEqual([[1, 12], [2, 11]]);
    expect(intentos[0].errorTexto).not.toContain('juan@x.com');

    await flushLotes();
    expect((await obtenerLote(99)).status).toBe('error');
  });

  it('reads back from the store itself once a new page has no lote in memory', async () => {
    const created = await registrarLote(buildRegistrarPayload('Persistido', defaultConfig(), leads));
    const idRegistro = created.registros![0].idRegistro;
    await registrarIntento({ idRegistro, proveedor: 'crustdata', metodo: 'nombre_pais', resultado: 'encontrado', posicion: 1, candidatos: 1, confianza: 0.8, credito: 1, esCreditoEstimado: false, duracionMs: 10, codigoHttp: 200, errorTexto: null, idConsulta: null, urlPerfil: null });
    expect(await actualizarEstado(created.idLote!, 'en_ejecucion')).toEqual({ ok: true });
    const backend = (await getStore().run(async (b) => b)) as Backend;
    const reopened = new LocalStore(async () => backend);
    resetStore(reopened);
    const one = await obtenerLote(created.idLote!);
    expect(one.status === 'ok' && one.detalle.intentos).toHaveLength(1);
    expect(one.status === 'ok' && one.detalle.lote.estado).toBe('en_ejecucion');
  });

  it('refuses writes for a lote that does not exist or with unknown codes', async () => {
    expect(await registrarIntento({ idRegistro: 50_001, proveedor: 'crustdata', metodo: 'email', resultado: 'encontrado', posicion: 1, candidatos: 0, confianza: null, credito: 0, esCreditoEstimado: false, duracionMs: null, codigoHttp: null, errorTexto: null, idConsulta: null, urlPerfil: null })).toMatchObject({ ok: false, error: 'not_found' });
    expect(await actualizarEstado(1, 'borrador')).toMatchObject({ ok: false });
    const created = await registrarLote(buildRegistrarPayload('x', defaultConfig(), leads));
    expect(await actualizarEstado(created.idLote!, 'otro' as never)).toEqual({ ok: false, error: 'invalid_input' });
    expect(await registrarLote({ ...buildRegistrarPayload('x', defaultConfig(), leads), registros: [] })).toEqual({ ok: false, error: 'invalid_input' });
  });
});

describe('export and import', () => {
  const seed = async () => {
    await saveSearch(search());
    await saveSearch(search({ tipo: 'companies', respuesta: { data: [{ name: 'Acme' }] } }));
    const consultaId = await guardarPerfil({ tipo: 'crustdata.persona', preset: null, cuerpo: {}, respuesta: { full_name: 'Ana' }, duracionMs: 1, fechaEjecucion: '2026-01-01T00:00:00Z' });
    const created = await registrarLote(buildRegistrarPayload('Con ficha', defaultConfig(), [makeLead({ idOportunidad: 5 })]));
    await registrarResultado({ idRegistro: created.registros![0].idRegistro, proveedor: 'crustdata', resultado: 'encontrado', metodo: 'nombre_pais', confianza: 0.9, credito: 1, idConsulta: consultaId, urlPerfil: null, esRevisadoManual: false });
    await actualizarEstado(created.idLote!, 'completado');
    return consultaId!;
  };

  it('writes one document with schema, version, date, tester name and both kinds of record', async () => {
    await seed();
    const doc = await buildExport();
    expect(doc).toMatchObject({ schema: EXPORT_SCHEMA, version: 1, exportadoEn: expect.any(String) });
    expect(doc.consultas).toHaveLength(3);
    expect(doc.lotes).toHaveLength(1);
    expect(exportFileName(new Date(2026, 11, 7))).toBe('integra-scraping-test-2026-12-07.json');
  });

  it('moves everything to another browser and reports what it did', async () => {
    await seed();
    const text = JSON.stringify(await buildExport());
    freshStore();
    const res = await importExport(text);
    expect(res).toEqual({ ok: true, consultas: 3, lotes: 1, existentes: 0 });
    expect(res.ok && importMessage(res)).toBe('Se importaron 3 consultas y 1 lote; 0 ya existían.');
    expect(await storageStats()).toMatchObject({ consultas: 3, lotes: 1 });
    const again = await buildExport();
    expect(again.lotes[0].nombre).toBe('Con ficha');
  });

  it('does not duplicate anything when the same file is imported again', async () => {
    await seed();
    const text = JSON.stringify(await buildExport());
    freshStore();
    await importExport(text);
    const second = await importExport(text);
    expect(second).toEqual({ ok: true, consultas: 0, lotes: 0, existentes: 4 });
    expect(second.ok && importMessage(second)).toBe('Se importaron 0 consultas y 0 lotes; 4 ya existían.');
    expect(await storageStats()).toMatchObject({ consultas: 3, lotes: 1 });
  });

  it('merges into a browser that already has data, renumbering and keeping the lote pointing at its consulta', async () => {
    const consultaId = await seed();
    const text = JSON.stringify(await buildExport());
    freshStore();
    await saveSearch(search({ preset: 'otro' }));
    await saveSearch(search({ preset: 'otro' }));
    await importExport(text);
    const doc = await buildExport();
    expect(doc.consultas.map((c) => c.id)).toEqual([1, 2, 3, 4, 5]);
    const fromFile = doc.consultas.find((c) => c.tipo === 'crustdata.persona')!;
    expect(fromFile.id).not.toBe(consultaId);
    expect(doc.lotes[0].resultados[0].idConsulta).toBe(fromFile.id);
  });

  it('exports one lote with the consultas it points to, and that file imports like any other', async () => {
    await seed();
    const doc = (await buildLoteExport(1)) as ExportFile;
    expect(doc.lotes).toHaveLength(1);
    expect(doc.consultas.map((c) => c.tipo)).toEqual(['crustdata.persona']);
    freshStore();
    expect(await importExport(JSON.stringify(doc))).toEqual({ ok: true, consultas: 1, lotes: 1, existentes: 0 });
    expect(await buildLoteExport(42)).toBeNull();
  });

  it('rejects files that are not a valid export, and imports nothing from them', async () => {
    await seed();
    const good = await buildExport();
    const attempts: unknown[] = [
      'not json at all',
      JSON.stringify([1, 2]),
      JSON.stringify({ ...good, schema: 'otra-cosa' }),
      JSON.stringify({ ...good, version: undefined }),
      JSON.stringify({ ...good, version: 0 }),
      JSON.stringify({ ...good, version: 99 }),
      JSON.stringify({ ...good, consultas: 'no' }),
      JSON.stringify({ ...good, consultas: [{ id: 1 }] }),
      JSON.stringify({ ...good, lotes: [{ ...good.lotes[0], estado: 'raro' }] }),
    ];
    freshStore();
    for (const text of attempts) {
      const res = await importExport(text as string);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.length).toBeGreaterThan(10);
    }
    expect(await storageStats()).toMatchObject({ consultas: 0, lotes: 0 });
    const newer = await importExport(JSON.stringify({ ...good, version: 99 }));
    expect(!newer.ok && newer.error).toContain('versión más nueva');
  });

  it('removes contact data from an edited file before saving it', async () => {
    await seed();
    const doc = await buildExport();
    const crust = doc.consultas.find((c) => c.tipo === 'crustdata.persona')!;
    crust.respuesta = { full_name: 'Ana', personal_emails: ['ana@gmail.com'] };
    freshStore();
    await importExport(JSON.stringify(doc));
    expect(JSON.stringify(await buildExport())).not.toMatch(EMAIL);
  });
});

describe('size and clearing', () => {
  it('counts both stores and estimates the size', async () => {
    expect(await storageStats()).toEqual({ consultas: 0, lotes: 0, bytes: 0, volatile: true });
    await saveSearch(search());
    await registrarLote(buildRegistrarPayload('x', defaultConfig(), [makeLead()]));
    const stats = await storageStats();
    expect(stats).toMatchObject({ consultas: 1, lotes: 1 });
    expect(stats.bytes).toBeGreaterThan(100);
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(3 * 1024 * 1024)).toMatch(/^3 MB$/);
  });

  it('clear-all empties both stores and numbering starts again', async () => {
    await saveSearch(search());
    await saveSearch(search());
    await registrarLote(buildRegistrarPayload('x', defaultConfig(), [makeLead()]));
    expect(await clearAll()).toEqual({ ok: true });
    expect(await storageStats()).toMatchObject({ consultas: 0, lotes: 0 });
    expect(await listarLotes()).toEqual({ status: 'ok', items: [] });
    const list = await listHistory({ tipo: 'jobs' });
    expect(list).toEqual({ status: 'ok', items: [] });
    expect(await saveSearch(search())).toMatchObject({ ok: true, idConsulta: 1 });
  });
});
