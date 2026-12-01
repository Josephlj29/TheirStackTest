import type { CSSProperties } from 'react';
import type { CreditBalance } from '../api/theirstack';
import { DATA_MODES, type DataMode } from '../lib/dataMode';
import { PRESETS, type Mode } from '../lib/filters';
import { formatCredits, type CatalogGroup, type Operation } from '../lib/openapiCatalog';
import { formatUsd, usdPerCredit, type PricingPlan } from '../lib/pricing';
import type { ProbeState } from '../lib/probe';
import type { ProviderDefinition, ProviderId } from '../providers/types';

// The rail has a fixed top (brand + provider switcher) and a slot. The active workspace fills
// the slot with its own navigation and credits through a portal, so each workspace keeps its
// state (presets, operations, results) while the shell stays provider-agnostic.

export type Area = 'explorar' | 'lotes';

interface RailProps {
  /** Work area: "Explorar" tests one provider at a time, "Lotes" enriches a sample of leads. */
  area: Area;
  onArea: (area: Area) => void;
  providers: ProviderDefinition[];
  active: ProviderDefinition;
  onProvider: (id: ProviderId) => void;
  /** Receives the element where the active workspace renders its navigation. */
  slotRef: (el: HTMLDivElement | null) => void;
  /** Where the active provider's answers come from. */
  dataMode: DataMode;
  /** Whether the server holds the active provider's credentials, which is what "Reales" needs. */
  realAvailable: boolean;
  onDataMode: (mode: DataMode) => void;
}

const DATA_NOTE: Record<DataMode, string> = {
  examples: 'Respuestas de la documentación: no gastan créditos.',
  synthetic: 'Registros inventados que siguen tus filtros: no gastan créditos.',
  real: 'Consultas reales al proveedor: consumen créditos.',
};

export function Rail({ area, onArea, providers, active, onProvider, slotRef, dataMode, realAvailable, onDataMode }: RailProps) {
  return (
    <aside className="rail" aria-label="Navegación">
      <div className="rail-brand">
        <strong>Scraping Test</strong>
        <span>Submódulo de Integra · BSG Institute</span>
      </div>

      <div className="modes area-modes" role="group" aria-label="Área de trabajo">
        <button type="button" aria-pressed={area === 'explorar'} onClick={() => onArea('explorar')}>
          Explorar
        </button>
        <button type="button" aria-pressed={area === 'lotes'} onClick={() => onArea('lotes')}>
          Lotes
        </button>
      </div>

      {area === 'explorar' && (
        <>
          <h2 className="rail-heading provider-heading" id="provider-heading">
            Proveedor
          </h2>
          {providers.length > 2 ? (
            <div className="provider-select control-wrap">
              <select
                className="control has-value"
                aria-labelledby="provider-heading"
                value={active.id}
                onChange={(e) => onProvider(e.target.value as ProviderId)}
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="providers" role="group" aria-labelledby="provider-heading" style={{ '--n': providers.length } as CSSProperties}>
              {providers.map((p) => (
                <button key={p.id} type="button" aria-pressed={p.id === active.id} onClick={() => onProvider(p.id)}>
                  {p.name}
                </button>
              ))}
            </div>
          )}
          <p className="provider-tagline">{active.tagline}</p>

          <h2 className="rail-heading data-heading" id="data-heading">
            Datos
          </h2>
          <div className="modes data-modes" role="group" aria-labelledby="data-heading">
            {DATA_MODES.map((m) => {
              const locked = m.id === 'real' && !realAvailable;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={dataMode === m.id}
                  disabled={locked}
                  aria-describedby={locked ? 'data-note' : undefined}
                  onClick={() => onDataMode(m.id)}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
          <p className="provider-tagline data-note" id="data-note">
            {DATA_NOTE[dataMode]}
            {!realAvailable && ` «Reales» estará disponible cuando el administrador habilite ${active.name}.`}
          </p>
        </>
      )}

      <div className="rail-slot" ref={slotRef} />
    </aside>
  );
}

// ---------- TheirStack navigation ----------

interface TheirStackRailProps {
  mode: Mode;
  activePreset: string | null;
  credits: CreditBalance | null;
  /** Credits spent by searches since the page was opened. */
  sessionCredits: number;
  plan: PricingPlan;
  onMode: (m: Mode) => void;
  onPreset: (code: string) => void;
  dataMode: DataMode;
  probe: ProbeState;
  onProbe: () => void;
}

export function TheirStackRailBody({ mode, activePreset, credits, sessionCredits, plan, onMode, onPreset, dataMode, probe, onProbe }: TheirStackRailProps) {
  const presets = PRESETS.filter((p) => p.mode === mode);
  const leftPct = credits ? (credits.credits_left / Math.max(credits.credits, 1)) * 100 : 0;

  return (
    <>
      <div className="modes" role="group" aria-label="Qué buscar">
        <button type="button" aria-pressed={mode === 'jobs'} onClick={() => onMode('jobs')}>
          Ofertas
        </button>
        <button type="button" aria-pressed={mode === 'companies'} onClick={() => onMode('companies')}>
          Empresas
        </button>
      </div>

      <h2 className="rail-heading" id="presets-heading">
        Preguntas guardadas
      </h2>
      <ul className="presets" aria-labelledby="presets-heading">
        {presets.map((p) => (
          <li key={p.code}>
            <button
              type="button"
              className="preset"
              aria-current={p.code === activePreset}
              onClick={() => onPreset(p.code)}
              title={p.question}
            >
              <span className="preset-code">{p.code}</span>
              <span className="preset-name">{p.name}</span>
            </button>
          </li>
        ))}
      </ul>

      {(credits || sessionCredits > 0 || dataMode === 'real') && (
        <div className="rail-credits">
          {credits && (
            <>
              <div className="figure-number">
                {credits.credits_left.toLocaleString('es-PE')} <small>/ {credits.credits.toLocaleString('es-PE')} créditos</small>
              </div>
              <div className="capacity" aria-hidden="true">
                <i style={{ width: `${leftPct}%` }} />
              </div>
              <p>
                {credits.used_credits.toLocaleString('es-PE')} usados
                {credits.earliest_expiration ? ` · vencen el ${new Date(credits.earliest_expiration).toLocaleDateString('es-PE')}` : ''}
              </p>
            </>
          )}
          {sessionCredits > 0 && <SessionLine credits={sessionCredits} plan={plan} />}
          {dataMode === 'real' && <ProbeBlock state={probe} onProbe={onProbe} />}
        </div>
      )}
    </>
  );
}

/** "Probar conexión (gratis)": reads the free balance endpoint, so it proves the key works without spending credits. */
function ProbeBlock({ state, onProbe }: { state: ProbeState; onProbe: () => void }) {
  return (
    <div className="probe">
      <button type="button" className="text-button" disabled={state.status === 'checking'} onClick={onProbe}>
        {state.status === 'checking' ? 'Probando…' : 'Probar conexión (gratis)'}
      </button>
      {state.status === 'ok' && (
        <p role="status">Conexión correcta{state.balance !== null ? ` · saldo ${formatCredits(state.balance)} créditos` : ''}</p>
      )}
      {state.status === 'error' && (
        <p role="alert" className="probe-error">
          {state.message}
        </p>
      )}
    </div>
  );
}

function SessionLine({ credits, plan }: { credits: number; plan: PricingPlan }) {
  return (
    <p className="session-credits">
      Créditos usados en esta sesión: {formatCredits(credits)}
      {plan.usd > 0 ? ` (≈ ${formatUsd(credits * usdPerCredit(plan))})` : ''}
    </p>
  );
}

// ---------- Catalog navigation ----------

export type CatalogRailStatus = 'loading' | 'error' | 'ready';

interface CatalogRailProps {
  status: CatalogRailStatus;
  groups: CatalogGroup[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onRetry: () => void;
  /** Credits left according to the provider's balance; null when unknown. */
  balance: number | null;
  sessionCredits: number;
  plan: PricingPlan;
  dataMode: DataMode;
  probe: ProbeState;
  onProbe: () => void;
}

function costTag(op: Operation): string | null {
  if (op.costCredits === null) return null;
  return `${formatCredits(op.costCredits)} cr.${op.perResult ? '/res.' : ''}`;
}

export function CatalogRailBody({ status, groups, selectedId, onSelect, onRetry, balance, sessionCredits, plan, dataMode, probe, onProbe }: CatalogRailProps) {
  return (
    <>
      {status === 'loading' && (
        <div className="rail-skeleton" role="status" aria-label="Cargando operaciones">
          {[0, 1, 2, 3, 4].map((i) => (
            <span className="skeleton" key={i} />
          ))}
        </div>
      )}

      {status === 'error' && (
        <div className="rail-note">
          <p>No se pudo cargar la lista de operaciones.</p>
          <button type="button" className="text-button" onClick={onRetry}>
            Reintentar
          </button>
        </div>
      )}

      {status === 'ready' &&
        groups.map((g) => (
          <section key={g.id} aria-labelledby={`group-${g.id}`}>
            <h2 className="rail-heading" id={`group-${g.id}`}>
              {g.label}
            </h2>
            <ul className="presets">
              {g.operations.map((op) => {
                const tag = costTag(op);
                return (
                  <li key={op.id}>
                    <button
                      type="button"
                      className="preset op"
                      aria-current={op.id === selectedId}
                      onClick={() => onSelect(op.id)}
                      title={op.detail || undefined}
                    >
                      <span className="op-name">{op.label}</span>
                      {tag && <span className="op-cost">{tag}</span>}
                      {(op.personalData || op.deprecated) && (
                        <span className="op-flags">
                          {op.personalData && <span className="op-flag">Datos personales</span>}
                          {op.deprecated && <span className="op-flag">Obsoleta</span>}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

      {(balance !== null || sessionCredits > 0 || dataMode === 'real') && (
        <div className="rail-credits">
          {balance !== null && (
            <div className="figure-number">
              {formatCredits(balance)} <small>créditos disponibles</small>
            </div>
          )}
          {sessionCredits > 0 && <SessionLine credits={sessionCredits} plan={plan} />}
          {dataMode === 'real' && <ProbeBlock state={probe} onProbe={onProbe} />}
        </div>
      )}
    </>
  );
}
