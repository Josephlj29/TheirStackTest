import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { listarLotes } from '../api/batch';
import type { ServiceStatus } from '../api/theirstack';
import { BatchRailBody, type LoteListView } from '../components/batch/BatchRail';
import { ConfigStep, type RunRequest } from '../components/batch/ConfigStep';
import { ResultsStep } from '../components/batch/ResultsStep';
import { RunStep } from '../components/batch/RunStep';
import { SampleStep } from '../components/batch/SampleStep';
import { SavedLote } from '../components/batch/SavedLote';
import { ConfirmRealDialog } from '../components/ConfirmRealDialog';
import { ChevronDown } from '../components/Icons';
import { PROVIDER_CODES, defaultConfig, selectPilot } from '../lib/batch/config';
import { formatCredits, formatMinutes } from '../lib/batch/estimate';
import { PROVIDER_LABEL } from '../lib/batch/labels';
import { buildSample, type SampleResult } from '../lib/batch/sample';
import type { BatchConfig, LeadMeta, ProviderCode } from '../lib/batch/types';
import { useBatchRun } from '../lib/batch/useBatchRun';
import { formatUsd } from '../lib/pricing';

type Step = 'muestra' | 'config' | 'ejecucion' | 'resultados';

const STEPS: { id: Step; label: string }[] = [
  { id: 'muestra', label: 'Muestra' },
  { id: 'config', label: 'Configuración' },
  { id: 'ejecucion', label: 'Ejecución' },
  { id: 'resultados', label: 'Resultados' },
];

const NOTE_KEY = 'integra-scraping-test:nota-metodologica:lotes';

function readNoteOpen(): boolean {
  try {
    return localStorage.getItem(NOTE_KEY) !== 'closed';
  } catch {
    return true;
  }
}

function writeNoteOpen(open: boolean) {
  try {
    localStorage.setItem(NOTE_KEY, open ? 'open' : 'closed');
  } catch {
    /* storage unavailable: the note still works, it just forgets its state */
  }
}

function newConfig(): BatchConfig {
  const now = new Date();
  const stamp = `${now.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' })} ${now.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })}`;
  return { ...defaultConfig(), name: `Piloto ${stamp}` };
}

function slug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

interface Props {
  /** Only the active area shows its main part and fills the rail; the state stays while the tester explores. */
  active: boolean;
  railSlot: HTMLElement | null;
  status: ServiceStatus | null;
}

/** The saved lotes, read when the "Lotes" area is open. */
function useLotes(storageOk: boolean | null, active: boolean) {
  const [list, setList] = useState<LoteListView>({ state: 'loading' });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (storageOk === false) {
      setList({ state: 'unavailable' });
      return;
    }
    if (storageOk === null || !active) return;
    let live = true;
    void listarLotes().then((res) => {
      if (!live) return;
      setList(res.status === 'ok' ? { state: 'ready', items: res.items } : res.status === 'not_configured' ? { state: 'unavailable' } : { state: 'error' });
    });
    return () => {
      live = false;
    };
  }, [storageOk, active, tick]);
  return { list, reload: useCallback(() => setTick((t) => t + 1), []) };
}

export function BatchWorkspace({ active, railSlot, status }: Props) {
  const storageOk = status ? status.storageConfigured : null;
  const keys = status?.providers ?? {};
  const { list, reload } = useLotes(storageOk, active);
  const run = useBatchRun(reload);
  const { view } = run;

  const [target, setTarget] = useState<{ kind: 'new' } | { kind: 'saved'; id: number }>({ kind: 'new' });
  const [step, setStep] = useState<Step>('muestra');
  const [sample, setSample] = useState<SampleResult | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string | null>(null);
  const [cfg, setCfg] = useState<BatchConfig>(newConfig);
  const [confirm, setConfirm] = useState<RunRequest | null>(null);
  const [noteOpen, setNoteOpen] = useState(readNoteOpen);

  const running = view?.status === 'running' || view?.status === 'paused';
  const usable = sample !== null && sample.leads.length > 0;
  const finished = view !== null && !running;

  const begin = () => {
    if (!sample) return;
    const leads = selectPilot(sample.leads, cfg.pilot);
    const snapshot: BatchConfig = JSON.parse(JSON.stringify(cfg)) as BatchConfig;
    snapshot.name = cfg.name.trim();
    void run.start({ name: snapshot.name, cfg: snapshot, leads, storageOk });
    setStep('ejecucion');
  };

  const requestRun = (req: RunRequest) => {
    if (cfg.mode === 'real') setConfirm(req);
    else begin();
  };

  const startNew = () => {
    if (running) {
      setTarget({ kind: 'new' });
      setStep('ejecucion');
      return;
    }
    run.reset();
    setSample(null);
    setSourceLabel(null);
    setCfg(newConfig());
    setStep('muestra');
    setTarget({ kind: 'new' });
  };

  const stepEnabled = (s: Step): boolean => {
    if (s === 'muestra') return !running;
    if (s === 'config') return usable && !running;
    if (s === 'ejecucion') return view !== null;
    return finished;
  };

  const resultsMeta = useMemo<LeadMeta[]>(() => (view ? view.leads.map((l) => ({ idOportunidad: l.idOportunidad, country: l.country, segment: l.segment })) : []), [view?.leads]); // eslint-disable-line react-hooks/exhaustive-deps
  const leadMap = useMemo(() => (view ? new Map(view.leads.map((l) => [l.idOportunidad, l])) : null), [view?.leads]); // eslint-disable-line react-hooks/exhaustive-deps
  const providerIds = view ? PROVIDER_CODES.filter((id) => view.cfg.providers[id].enabled) : [];

  const confirmSummary = confirm
    ? (() => {
        const ids = confirm.estimates.map((e) => e.providerId);
        const max = confirm.estimates.reduce((s, e) => s + e.creditsMax, 0);
        const priced = confirm.estimates.filter((e) => e.usdMax !== null);
        const usd = priced.reduce((s, e) => s + (e.usdMax ?? 0), 0);
        const balances = ids.filter((id) => confirm.balances[id] != null).map((id) => `${PROVIDER_LABEL[id]} ${formatCredits(confirm.balances[id] ?? 0)}`);
        const minutes = Math.max(...confirm.estimates.map((e) => e.minutesMax));
        const caps = ids.map((id) => `${PROVIDER_LABEL[id]} ${formatCredits(cfg.providers[id].creditCap ?? 0)} cr.`);
        return {
          providerName: ids.map((id) => PROVIDER_LABEL[id]).join(' y '),
          operation: `Lote «${cfg.name.trim()}»: ${selectPilot(sample?.leads ?? [], cfg.pilot).length.toLocaleString('es-PE')} leads`,
          credits: max,
          creditsText: `${formatCredits(max)} créditos`,
          usd: priced.length > 0 ? `${formatUsd(usd)}${priced.length < ids.length ? ' (solo los proveedores con precio publicado)' : ''}` : null,
          balanceText: balances.length > 0 ? balances.join(' · ') : null,
          extraRows: [
            { label: 'Duración estimada', value: minutes < 1 ? 'menos de 1 min' : `hasta ${formatMinutes(minutes)}` },
            { label: 'Tope por proveedor', value: caps.join(' · ') },
          ],
          note: 'Es el máximo posible: casi siempre se gasta menos. Cada proveedor se detiene solo al llegar a su tope, y puedes pausar o cancelar cuando quieras.',
          allowSkip: false,
        };
      })()
    : null;

  const fuenteOf = () => (view ? `Lote «${view.name}», ${view.cfg.mode === 'simulacion' ? 'simulación' : 'consultas reales'}, ${view.leads.length} leads` : '');

  return (
    <>
      {active &&
        railSlot &&
        createPortal(
          <BatchRailBody
            list={list}
            selectedId={target.kind === 'saved' ? target.id : null}
            onSelect={(id) => setTarget({ kind: 'saved', id })}
            onNew={startNew}
            onReload={reload}
            newDisabled={false}
            creating={target.kind === 'new'}
          />,
          railSlot,
        )}

      <main className="work" hidden={!active}>
        <header className="question">
          <div>
            <h1>Lotes de enriquecimiento de perfiles</h1>
            <p>Busca a las personas de una muestra de leads en cada proveedor y compara cuántas encuentra, cuánto cuesta y qué tan completo viene el perfil.</p>
          </div>
        </header>

        <details
          className="method-note"
          open={noteOpen}
          onToggle={(e) => {
            const next = e.currentTarget.open;
            if (next !== noteOpen) {
              setNoteOpen(next);
              writeNoteOpen(next);
            }
          }}
        >
          <summary>
            <ChevronDown className="chevron" />
            Nota metodológica
          </summary>
          <div className="method-body">
            <p>
              Cada lead se busca con un orden fijo y se detiene en el primer acierto confiable: celular, email, nombre con empresa y, al final, nombre con país. Si el nombre del perfil no se parece al del lead, o hay varios
              candidatos, la coincidencia queda «por revisar» y decides tú.
            </p>
            <ul>
              <li>
                <b>Costo:</b> se pide a cada proveedor que no cobre las búsquedas sin resultado. Antes de empezar verás el mínimo y el máximo de créditos, y cada proveedor se detiene al llegar a su tope.
              </li>
              <li>
                <b>Privacidad:</b> los celulares y emails de los leads solo viven en esta pestaña. No se guardan en el navegador ni en la base de pruebas, y no salen en la exportación.
              </li>
              <li>
                <b>Simulación:</b> recorre todo el flujo sin llamar a los proveedores ni gastar créditos, con resultados inventados.
              </li>
              <li>
                <b>TheirStack:</b> no ofrece datos de personas, por eso no participa en el lote.
              </li>
            </ul>
          </div>
        </details>

        {target.kind === 'saved' ? (
          <SavedLote id={target.id} key={target.id} />
        ) : (
          <>
            <div className="tabs batch-steps" role="tablist" aria-label="Pasos del lote">
              {STEPS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  id={`step-${s.id}`}
                  className="tab"
                  aria-selected={step === s.id}
                  aria-controls="batch-panel"
                  disabled={!stepEnabled(s.id)}
                  onClick={() => setStep(s.id)}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div id="batch-panel" role="tabpanel" aria-labelledby={`step-${step}`} className="batch-panel">
              {step === 'muestra' && (
                <SampleStep
                  sample={sample}
                  sourceLabel={sourceLabel}
                  onSample={(text, label) => {
                    setSample(buildSample(text));
                    setSourceLabel(label);
                  }}
                  onNext={() => setStep('config')}
                />
              )}
              {step === 'config' && sample && <ConfigStep cfg={cfg} onCfg={setCfg} leads={sample.leads} keys={keys} storageOk={storageOk} onRun={requestRun} onBack={() => setStep('muestra')} />}
              {step === 'ejecucion' && view && <RunStep view={view} onPause={run.pause} onResume={run.resume} onCancel={run.cancel} onResults={() => setStep('resultados')} />}
              {step === 'resultados' && view && (
                <ResultsStep
                  title={`Resultados de «${view.name}»`}
                  stamp={view.cfg.mode === 'simulacion' ? 'Simulación' : null}
                  fuente={fuenteOf()}
                  metas={resultsMeta}
                  outcomes={view.outcomes}
                  attempts={view.attempts}
                  providerIds={providerIds as ProviderCode[]}
                  leads={leadMap}
                  acceptFetches={(p) => view.cfg.providers[p].fetchProfile}
                  onAccept={run.accept}
                  onDiscard={run.discard}
                  filename={`lote-${slug(view.name) || 'sin-nombre'}-${new Date().toISOString().slice(0, 10)}.csv`}
                />
              )}
            </div>
          </>
        )}
      </main>

      {confirm && confirmSummary && (
        <ConfirmRealDialog
          summary={confirmSummary}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            begin();
          }}
        />
      )}
    </>
  );
}
