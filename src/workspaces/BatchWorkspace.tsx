import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { listarLotes } from '../api/batch';
import type { ServiceStatus } from '../api/theirstack';
import { BatchRailBody, type LoteListView } from '../components/batch/BatchRail';
import { ConfigStep, type RunRequest } from '../components/batch/ConfigStep';
import { ResultsStep } from '../components/batch/ResultsStep';
import { RunStep, StorageLine } from '../components/batch/RunStep';
import { SampleStep } from '../components/batch/SampleStep';
import { SavedLote } from '../components/batch/SavedLote';
import { ConfirmRealDialog } from '../components/ConfirmRealDialog';
import { ChevronDown } from '../components/Icons';
import { PROVIDER_CODES, selectPilot } from '../lib/batch/config';
import { BATCH_ONLY_PROVIDERS, newDraft } from '../lib/batch/newDraft';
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

function newConfig(keys: ServiceStatus['providers']): BatchConfig {
  const now = new Date();
  const stamp = `${now.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' })} ${now.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })}`;
  return { ...newDraft(keys), name: `Piloto ${stamp}` };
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
  /** Availability per provider: the server's keys plus the tester's own. */
  status: ServiceStatus;
  /** Opens the Configuración area, where the tester adds a key. */
  onOpenSettings: () => void;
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

export function BatchWorkspace({ active, railSlot, status, onOpenSettings }: Props) {
  const storageOk = status.storageConfigured;
  const keys = status.providers;
  const { list, reload } = useLotes(storageOk, active);
  const run = useBatchRun(reload);
  const { view } = run;

  const [target, setTarget] = useState<{ kind: 'new' } | { kind: 'saved'; id: number }>({ kind: 'new' });
  const [step, setStep] = useState<Step>('muestra');
  const [sample, setSample] = useState<SampleResult | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string | null>(null);
  const [cfg, setCfg] = useState<BatchConfig>(() => newConfig(keys));
  const [confirm, setConfirm] = useState<RunRequest | null>(null);
  const [noteOpen, setNoteOpen] = useState(readNoteOpen);

  const running = view?.status === 'running' || view?.status === 'paused';

  // A provider that gains a key (added in Configuración) is offered in the open draft. A running or saved lote keeps its own snapshot.
  const prevKeys = useRef(keys);
  useEffect(() => {
    const prev = prevKeys.current;
    prevKeys.current = keys;
    const gained = BATCH_ONLY_PROVIDERS.filter((id) => keys[id] === true && prev[id] !== true);
    if (gained.length === 0) return;
    setCfg((c) => {
      const providers = { ...c.providers };
      for (const id of gained) providers[id] = { ...providers[id], enabled: true };
      return { ...c, providers };
    });
  }, [keys]);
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
    setCfg(newConfig(keys));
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
        const max = confirm.estimates.reduce((s, e) => s + (e.providerId==='lusha' ? (cfg.providers.lusha.creditCap ?? 0) : e.creditsMax), 0);
        const priced = confirm.estimates.filter((e) => e.usdMax !== null);
        const usd = priced.reduce((s, e) => s + (e.usdMax ?? 0), 0);
        const balances = ids.filter((id) => confirm.balances[id] != null).map((id) => `${PROVIDER_LABEL[id]} ${formatCredits(confirm.balances[id] ?? 0)}`);
        const minutes = confirm.estimates.reduce((n,e)=>n+e.minutesMax,0);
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
          note: 'Es el máximo posible: casi siempre se gasta menos. Los proveedores siguientes omiten los leads ya encontrados, y puedes pausar o cancelar cuando quieras.',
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
              Cada proveedor usa los identificadores que admite y que seleccionaste. Al encontrar una ficha confiable, se omiten los proveedores siguientes para ese lead. Si el nombre del perfil no se parece al del lead, o hay varios
              candidatos, la coincidencia queda «por revisar» y decides tú.
            </p>
            <ul>
              <li>
                <b>Costo:</b> las tarifas dependen del proveedor y del plan. Antes de iniciar el modo real, revisa los proveedores seleccionados y sus topes.
              </li>
              <li>
                <b>Privacidad:</b> en modo real se envían los identificadores necesarios a los proveedores seleccionados. No se guardan los celulares ni los correos de entrada en la base de pruebas ni en la exportación.
              </li>
              <li>
                <b>Simulación:</b> usa resultados inventados, sin llamadas a proveedores ni créditos. No prueba que se guarden fichas reales en Supabase.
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
              {step === 'config' && sample && <ConfigStep cfg={cfg} onCfg={setCfg} leads={sample.leads} keys={keys} storageOk={storageOk} onOpenSettings={onOpenSettings} onRun={requestRun} onBack={() => setStep('muestra')} />}
              {step === 'ejecucion' && view && <RunStep view={view} onPause={run.pause} onResume={run.resume} onCancel={run.cancel} onResults={() => setStep('resultados')} />}
              {step === 'resultados' && view && (
                <ResultsStep
                  title={`Resultados de «${view.name}»`}
                  stamp={view.cfg.mode === 'simulacion' ? 'Simulación' : null}
                  note={<StorageLine view={view} />}
                  fuente={fuenteOf()}
                  metas={resultsMeta}
                  outcomes={view.outcomes}
                  attempts={view.attempts}
                  providerIds={providerIds as ProviderCode[]}
                  leads={leadMap}
                  acceptFetches={(p) => view.cfg.providers[p].fetchProfile && p!=='lusha' && p!=='peopledatalabs'}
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
