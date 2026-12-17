import { describe, expect, it } from 'vitest';
import { defaultConfig } from './config';
import { BatchRecorder, type BatchApi } from './recorder';
import { makeLead } from './testLead';
import type { AttemptRecord, LeadOutcome } from './types';

function fakeApi(over: Partial<BatchApi> = {}) {
  const log: { kind: string; payload: unknown }[] = [];
  const api: BatchApi = {
    registrarLote: async (p) => {
      log.push({ kind: 'lote', payload: p });
      return { ok: true, idLote: 9, registros: p.registros.map((r) => ({ idRegistro: 100 + r.posicion, idOportunidad: r.idOportunidad, posicion: r.posicion })) };
    },
    registrarIntento: async (p) => {
      log.push({ kind: 'intento', payload: p });
      return { ok: true, idIntento: 1 };
    },
    registrarResultado: async (p) => {
      log.push({ kind: 'resultado', payload: p });
      return { ok: true, idResultado: 1 };
    },
    actualizarEstado: async (idLote, estado) => {
      log.push({ kind: 'estado', payload: { idLote, estado } });
      return { ok: true };
    },
    ...over,
  };
  return { api, log };
}

const leads = [makeLead({ idOportunidad: 11, phone: '+51987654321', firstName: 'Zacarías' }), makeLead({ idOportunidad: 12 })];

const attempt = (id: number, extra: Partial<AttemptRecord> = {}): AttemptRecord => ({
  providerId: 'enrichlayer',
  idOportunidad: id,
  method: 'celular',
  result: 'encontrado',
  position: 1,
  candidateCount: 1,
  confidence: 0.9,
  credits: 3,
  creditsEstimated: true,
  durationMs: 120,
  httpCode: null,
  errorText: null,
  idConsulta: null,
  profileUrl: 'https://example.com/in/x',
  at: '2026-01-01T00:00:00.000Z',
  ...extra,
});

const outcome = (id: number, extra: Partial<LeadOutcome> = {}): LeadOutcome => ({
  providerId: 'enrichlayer',
  idOportunidad: id,
  result: 'encontrado',
  method: 'celular',
  confidence: 0.9,
  credits: 4,
  idConsulta: 55,
  profileUrl: 'https://example.com/in/x',
  profile: null,
  candidates: [],
  reason: null,
  manuallyReviewed: false,
  ...extra,
});

describe('BatchRecorder', () => {
  it('registers the lote without contact data and marks it as running', async () => {
    const { api, log } = fakeApi();
    const res = await BatchRecorder.create('Piloto', defaultConfig(), leads, api);
    expect(res.status).toBe('ok');
    expect(log.map((l) => l.kind)).toEqual(['lote', 'estado']);
    expect(JSON.stringify(log[0].payload)).not.toMatch(/987654321|Zacar/);
    expect(log[1].payload).toEqual({ idLote: 9, estado: 'en_ejecucion' });
  });

  it('reports a lote that could not be saved instead of failing', async () => {
    const { api } = fakeApi({ registrarLote: async () => ({ ok: false, error: 'save_failed' }) });
    expect((await BatchRecorder.create('x', defaultConfig(), leads, api)).status).toBe('error');
  });

  it('sends attempts and results keyed by the registro of each lead, in order', async () => {
    const { api, log } = fakeApi();
    const res = await BatchRecorder.create('x', defaultConfig(), leads, api);
    if (res.status !== 'ok') throw new Error('not ok');
    res.recorder.recordAttempt(attempt(12, { method: 'email', position: 2 }));
    res.recorder.recordOutcome(outcome(12, { manuallyReviewed: true }));
    await res.recorder.flush();
    const [, , intento, resultado] = log;
    expect(intento.payload).toMatchObject({ idRegistro: 102, proveedor: 'enrichlayer', metodo: 'email', posicion: 2, credito: 3, esCreditoEstimado: true, codigoHttp: null });
    expect(resultado.payload).toMatchObject({ idRegistro: 102, resultado: 'encontrado', metodo: 'celular', idConsulta: 55, esRevisadoManual: true, credito: 4 });
  });

  it('ignores leads that were not registered', async () => {
    const { api, log } = fakeApi();
    const res = await BatchRecorder.create('x', defaultConfig(), leads, api);
    if (res.status !== 'ok') throw new Error('not ok');
    res.recorder.recordAttempt(attempt(999));
    await res.recorder.flush();
    expect(log.filter((l) => l.kind === 'intento')).toEqual([]);
  });

  it('retries a failed write twice and then counts it as lost without stopping', async () => {
    let tries = 0;
    const { api } = fakeApi({
      registrarIntento: async () => {
        tries++;
        return { ok: false, error: 'save_failed' };
      },
    });
    const res = await BatchRecorder.create('x', defaultConfig(), leads, api);
    if (res.status !== 'ok') throw new Error('not ok');
    res.recorder.recordAttempt(attempt(11));
    res.recorder.recordAttempt(attempt(12));
    await res.recorder.flush();
    expect(tries).toBe(6);
    expect(res.recorder.failures).toBe(2);
  });

  it('updates the state of the lote', async () => {
    const { api, log } = fakeApi();
    const res = await BatchRecorder.create('x', defaultConfig(), leads, api);
    if (res.status !== 'ok') throw new Error('not ok');
    res.recorder.setState('completado');
    await res.recorder.flush();
    expect(log[log.length - 1].payload).toEqual({ idLote: 9, estado: 'completado' });
  });
});
