import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildSample, demoSampleText } from './sample';
import { runBatch } from './engine';
import { BATCH_ADAPTERS } from './providers';
import { createSimulatedTransport } from './simulate';
import { exportRows } from './report';
import { expect, it, vi } from 'vitest';
import { RunStep } from '../../components/batch/RunStep';
import type { RunView } from './useBatchRun';
import { defaultConfig } from './config';
import { sanitizeResultado, toResultadoRpc } from './wire';
import { guardarPerfil } from '../../api/batch';
import { getHistory } from '../../api/history';
import { singleSummary } from './profileOnePass';
import { Rail } from '../../components/Rail';
import { PROVIDERS } from '../../providers/registry';
import { newDraft } from './newDraft';

it('starts in simulation and enables only new providers with configured keys', () => {
  for (const [peopledatalabs, lusha] of [
    [true, false],
    [false, true],
    [false, false],
    [true, true],
  ]) {
    const cfg = newDraft({ peopledatalabs, lusha });
    expect(cfg.providers.peopledatalabs.enabled).toBe(peopledatalabs);
    expect(cfg.providers.lusha.enabled).toBe(lusha);
    expect(cfg.mode).toBe('simulacion');
    expect(cfg.saveSimulation).toBe(false);
    expect(cfg.providers.lusha.creditCap).toBeNull();
  }
});

it('does not share selections between drafts or infer configuration from an absent key', () => {
  const keys = { lusha: true };
  const previous = newDraft(keys);
  previous.providers.lusha.enabled = false;
  const next = newDraft(keys);
  expect(next.providers.lusha.enabled).toBe(true);
  expect(next.providers.peopledatalabs.enabled).toBe(false);
  expect(previous.providers.lusha.enabled).toBe(false);
});

it('offers the two batch-only providers as individual queries inside the Explore selector', () => {
  const noop = () => {};
  const html = renderToStaticMarkup(
    createElement(Rail, {
      area: 'explorar',
      onArea: noop,
      onIndividual: noop,
      providers: PROVIDERS,
      active: PROVIDERS[0],
      onProvider: noop,
      slotRef: noop,
      dataMode: 'examples',
      realAvailable: false,
      ownKeyCount: 0,
      onDataMode: noop,
    }),
  );
  expect(html).toContain('label="Consulta individual"');
  expect(html).not.toContain('Enriquecimiento en Lotes');
  expect(html).toContain('People Data Labs · consulta individual');
  expect(html).toContain('Lusha · consulta individual');
  expect(html).toContain('Individual');
});

it('reports an unconfirmed profile even when saving the batch header succeeded', () => {
  const cfg = defaultConfig();
  cfg.mode = 'real';
  const view: RunView = {
    status: 'done',
    cfg,
    name: 'Prueba',
    leads: [],
    totals: { enrichlayer: null, crustdata: null, peopledatalabs: null, lusha: null },
    outcomes: [
      {
        providerId: 'lusha',
        idOportunidad: 1,
        result: 'encontrado',
        method: 'email',
        confidence: 1,
        credits: 1,
        profile: { jobTitle: { title: 'Analista' } },
        profileUrl: null,
        idConsulta: null,
        candidates: [],
        reason: null,
        manuallyReviewed: false,
      },
    ],
    attempts: [],
    log: [],
    startedAt: 0,
    endedAt: 1,
    throttle: null,
    storage: { kind: 'saved', idLote: 2, failures: 0 },
  };
  const noop = () => {};
  const html = renderToStaticMarkup(
    createElement(RunStep, { view, onCancel: noop, onPause: noop, onResume: noop, onResults: noop }),
  );
  expect(html).toContain('Guardado parcial');
  expect(html).toContain('sin guardado confirmado');
});

it('simulates both configured providers in a batch and exports their outcomes without any fetch or profile writes', async () => {
  const cfg = newDraft({ peopledatalabs: true, lusha: true });
  cfg.providers.enrichlayer.enabled = false;
  cfg.providers.crustdata.enabled = false;
  const leads = buildSample(demoSampleText()).leads;
  const saveProfile = vi.fn();
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
    throw new Error('network forbidden');
  });
  try {
    const summary = await runBatch(leads, cfg, BATCH_ADAPTERS, {
      transport: createSimulatedTransport(leads, 7, { delayMs: [0, 0] }),
      now: () => 0,
      sleep: async () => {},
      saveProfile,
    }).promise;
    for (const id of ['peopledatalabs', 'lusha'] as const) {
      expect(summary.providers[id].credits).toBe(0);
      expect(exportRows(leads, summary.outcomes).some((row) => row.providerId === id && row.currentJob)).toBe(true);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(saveProfile).not.toHaveBeenCalled();
  } finally {
    fetchSpy.mockRestore();
  }
});

it.each(['peopledatalabs', 'lusha'] as const)(
  'reads a saved professional card from mocked storage, not from %s again',
  async (id) => {
    const profile =
      id === 'peopledatalabs'
        ? { full_name: 'Persona Ejemplo', job_title: 'Analista' }
        : { firstName: 'Persona', lastName: 'Ejemplo', jobTitle: { title: 'Analista' } };
    const tipo = `${id}.persona` as const;
    const responses = [
      { ok: true, idConsulta: 79 },
      { ok: true, item: { idConsulta: 79, tipo, proveedor: id, respuesta: profile } },
    ];
    const http = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(responses.shift()));
    try {
      const savedId = await guardarPerfil({
        tipo,
        preset: null,
        cuerpo: {},
        respuesta: profile,
        duracionMs: 10,
        fechaEjecucion: '2026-01-01T00:00:00Z',
      });
      expect(savedId).toBe(79);
      const detail = await getHistory(savedId!);
      expect(detail.status).toBe('ok');
      if (detail.status === 'ok') expect(singleSummary(id, detail.item.respuesta).currentJob).toBe('Analista');
      expect(http.mock.calls.map(([url]) => url)).toEqual(['/__guardar', '/__historial/79']);
    } finally {
      http.mockRestore();
    }
  },
);

it.each(['peopledatalabs', 'lusha'])('retains the profile lookup ID in the saved result payload: %s', (proveedor) => {
  const clean = sanitizeResultado({
    idRegistro: 1,
    proveedor,
    resultado: 'encontrado',
    metodo: 'email',
    confianza: 0.9,
    credito: 1,
    idConsulta: 79,
    urlPerfil: null,
    esRevisadoManual: false,
  });
  expect(clean).not.toBeNull();
  expect(toResultadoRpc(clean!, 'test')).toMatchObject({ p_codigoproveedor: proveedor, p_idconsulta: 79 });
});
