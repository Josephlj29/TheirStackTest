import { useId, useState, type ReactNode } from 'react';
import { normalizeDomain, platformDomains, type Filters, type Mode, type Preset } from '../lib/filters';
import {
  COMPANY_ORDER,
  COMPANY_SIZE,
  COMPANY_TYPE,
  COUNTRIES,
  EMPLOYMENT,
  FUNDING_STAGES,
  JOB_ORDER,
  LIMITS,
  MAX_AGE_DAYS,
  MIN_SALARY,
  PLATFORMS,
  PLATFORM_MODE,
  ROLE_FAMILIES,
  SENIORITY,
  SKILLS,
  WORKPLACE,
  labelOf,
  type Option,
} from '../lib/options';
import { CREDITS_PER_RECORD, PRICING_PLANS, estimateCredits, formatUsd, usdPerCredit, type PricingPlan } from '../lib/pricing';
import { simulationMarker, type DataMode } from '../lib/dataMode';
import type { MockScenario } from '../lib/mock/scenarios';
import { MultiCombo, SingleCombo } from './Combo';
import { Close, Code, Columns, Info, ListTable, Play, Reset, Sliders } from './Icons';
import { ScenarioPicker } from './ScenarioPicker';
import { SyntheticLine } from './SyntheticLine';

interface Props {
  mode: Mode;
  filters: Filters;
  preset: Preset | null;
  creditsLeft: number | null;
  /** Reference plan used only to show money estimates. */
  plan: PricingPlan;
  onPlan: (id: string) => void;
  loading: boolean;
  onChange: (f: Filters) => void;
  onReset: () => void;
  onRun: () => void;
  /** Number of API parameters typed manually in the params sheet. */
  overrideCount: number;
  onShowRequest: () => void;
  onShowParams: () => void;
  onShowFields: () => void;
  /** Number of fields a result can carry, once known. */
  fieldCount: number | null;
  /** True when live search is not available (no key on the server). */
  liveDisabled: boolean;
  /** Opens the Configuración area, where the tester adds a key. */
  onOpenSettings: () => void;
  /** Where the run's answer comes from: a documented example, invented records or the service. Only `real` needs a key and spends credits. */
  dataMode: DataMode;
  scenarios: MockScenario[];
  scenarioId: string;
  onScenario: (id: string) => void;
  /** Synthetic mode: how many records the next run invents, whether it can run yet, and the "Regenerar" action. */
  syntheticCount: number;
  syntheticReady: boolean;
  onRegenerate: () => void;
}

type MultiKey = 'countries' | 'roles' | 'skills' | 'seniority' | 'workplace' | 'employment' | 'funding' | 'platforms';

const MULTI_LABELS: Record<MultiKey, { label: string; options: Option[] }> = {
  countries: { label: 'País', options: COUNTRIES },
  roles: { label: 'Área', options: ROLE_FAMILIES },
  skills: { label: 'Habilidad', options: SKILLS },
  seniority: { label: 'Seniority', options: SENIORITY },
  workplace: { label: 'Modalidad', options: WORKPLACE },
  employment: { label: 'Empleo', options: EMPLOYMENT },
  funding: { label: 'Financiamiento', options: FUNDING_STAGES },
  platforms: { label: 'Plataforma', options: PLATFORMS },
};

const PRICING_PLAN_OPTIONS: Option<string>[] = PRICING_PLANS.map((p) => ({ value: p.id, label: p.label }));

const JOB_CHIP_KEYS: MultiKey[] = ['countries', 'roles', 'skills', 'seniority', 'workplace', 'employment'];
const COMPANY_CHIP_KEYS: MultiKey[] = ['countries', 'roles', 'skills', 'seniority', 'workplace', 'funding'];

interface ChipItem {
  id: string;
  group: string;
  label: string;
  onRemove: () => void;
}

export function FilterPanel({
  mode,
  filters: f,
  preset,
  creditsLeft,
  plan,
  onPlan,
  loading,
  onChange,
  onReset,
  onRun,
  overrideCount,
  onShowRequest,
  onShowParams,
  onShowFields,
  fieldCount,
  liveDisabled,
  onOpenSettings,
  dataMode,
  scenarios,
  scenarioId,
  onScenario,
  syntheticCount,
  syntheticReady,
  onRegenerate,
}: Props) {
  const simulated = dataMode !== 'real';
  const [showMore, setShowMore] = useState(false);
  const domainsId = useId();
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => onChange({ ...f, [key]: value });

  const multi = (key: MultiKey, label?: string, placeholder?: string) => (
    <MultiCombo
      label={label ?? MULTI_LABELS[key].label}
      values={f[key]}
      options={MULTI_LABELS[key].options}
      onChange={(v) => set(key, v)}
      placeholder={placeholder}
    />
  );

  const primary: ReactNode[] =
    mode === 'jobs'
      ? [
          multi('countries', 'País', 'Todos los países'),
          <SingleCombo key="age" label="Publicadas en" value={f.maxAgeDays} options={MAX_AGE_DAYS} onChange={(v) => set('maxAgeDays', v)} />,
          multi('roles', 'Área del puesto', 'Cualquier área'),
          multi('seniority', 'Seniority'),
          multi('workplace', 'Modalidad'),
          multi('platforms', 'Plataforma', 'Todas'),
          <SingleCombo key="limit" label="Resultados" value={f.limit} options={LIMITS} onChange={(v) => set('limit', v)} />,
        ]
      : [
          multi('countries', 'País de la empresa', 'Todos los países'),
          multi('roles', 'Contratando en', 'Cualquier área'),
          <SingleCombo key="age" label="Ofertas de los" value={f.maxAgeDays} options={MAX_AGE_DAYS} onChange={(v) => set('maxAgeDays', v)} />,
          <SingleCombo key="size" label="Tamaño" value={f.companySize} options={COMPANY_SIZE} onChange={(v) => set('companySize', v)} />,
          <SingleCombo key="order" label="Ordenar por" value={f.order} options={COMPANY_ORDER} onChange={(v) => set('order', v)} />,
          multi('platforms', 'Plataforma', 'Todas'),
          <SingleCombo key="limit" label="Resultados" value={f.limit} options={LIMITS} onChange={(v) => set('limit', v)} />,
        ];

  const secondary: ReactNode[] =
    mode === 'jobs'
      ? [
          multi('skills', 'Habilidad en la descripción'),
          multi('employment', 'Tipo de empleo'),
          <SingleCombo key="salary" label="Salario mínimo" value={f.minSalary} options={MIN_SALARY} onChange={(v) => set('minSalary', v)} />,
          <SingleCombo key="size" label="Tamaño de empresa" value={f.companySize} options={COMPANY_SIZE} onChange={(v) => set('companySize', v)} />,
          <SingleCombo key="ctype" label="Tipo de empresa" value={f.companyType} options={COMPANY_TYPE} onChange={(v) => set('companyType', v)} />,
          <SingleCombo key="order" label="Ordenar por" value={f.order} options={JOB_ORDER} onChange={(v) => set('order', v)} />,
          <SingleCombo key="pmode" label="Uso de la plataforma" value={f.platformMode} options={PLATFORM_MODE} onChange={(v) => set('platformMode', v)} />,
          <div key="domains" className="field">
            <label htmlFor={domainsId}>Otros dominios</label>
            <input
              id={domainsId}
              className="control text-input"
              type="text"
              value={f.customDomains}
              placeholder="bumeran.com.pe, aptitus.com"
              spellCheck={false}
              onChange={(e) => set('customDomains', e.target.value)}
            />
          </div>,
          <TotalToggle key="total" checked={f.includeTotal} onChange={(v) => set('includeTotal', v)} />,
        ]
      : [
          multi('skills', 'Habilidad pedida'),
          multi('seniority', 'Seniority buscado'),
          multi('workplace', 'Modalidad ofrecida'),
          multi('funding', 'Financiamiento'),
          <SingleCombo key="ctype" label="Tipo de empresa" value={f.companyType} options={COMPANY_TYPE} onChange={(v) => set('companyType', v)} />,
          <SingleCombo key="pmode" label="Uso de la plataforma" value={f.platformMode} options={PLATFORM_MODE} onChange={(v) => set('platformMode', v)} />,
          <div key="domains" className="field">
            <label htmlFor={domainsId}>Otros dominios</label>
            <input
              id={domainsId}
              className="control text-input"
              type="text"
              value={f.customDomains}
              placeholder="bumeran.com.pe, aptitus.com"
              spellCheck={false}
              onChange={(e) => set('customDomains', e.target.value)}
            />
          </div>,
          <TotalToggle key="total" checked={f.includeTotal} onChange={(v) => set('includeTotal', v)} />,
        ];

  const secondaryActive =
    mode === 'jobs'
      ? [f.skills.length, f.employment.length, f.minSalary, f.companySize !== 'any', f.companyType !== 'all', f.order !== 'date_posted', f.includeTotal, f.platformMode !== 'include', f.customDomains.trim()].filter(Boolean).length
      : [f.skills.length, f.seniority.length, f.workplace.length, f.funding.length, f.companyType !== 'direct_employer', f.includeTotal, f.platformMode !== 'include', f.customDomains.trim()].filter(Boolean).length;

  const chipKeys = mode === 'jobs' ? JOB_CHIP_KEYS : COMPANY_CHIP_KEYS;
  const platformGroup = f.platformMode === 'exclude' ? 'Excluye' : 'Plataforma';
  const customList = [...new Set(f.customDomains.split(/[,;]/).map(normalizeDomain).filter(Boolean))].filter((d) => !f.platforms.includes(d));
  const chips: ChipItem[] = [
    ...chipKeys.flatMap((key) =>
      f[key].map((v) => ({
        id: `${key}-${v}`,
        group: MULTI_LABELS[key].label,
        label: labelOf(MULTI_LABELS[key].options, v),
        onRemove: () =>
          set(
            key,
            f[key].filter((x) => x !== v),
          ),
      })),
    ),
    ...f.platforms.map((v) => ({
      id: `platforms-${v}`,
      group: platformGroup,
      label: labelOf(PLATFORMS, v),
      onRemove: () =>
        set(
          'platforms',
          f.platforms.filter((x) => x !== v),
        ),
    })),
    ...customList.map((d) => ({
      id: `domain-${d}`,
      group: platformGroup,
      label: d,
      onRemove: () =>
        set(
          'customDomains',
          f.customDomains
            .split(/[,;]/)
            .filter((x) => normalizeDomain(x) !== d)
            .join(', '),
        ),
    })),
  ];
  const hasPlatformFilter = platformDomains(f).length > 0;

  const cost = estimateCredits(mode, f.limit);
  const perRecord = CREDITS_PER_RECORD[mode];
  const unit = mode === 'jobs' ? 'oferta' : 'empresa';
  const money = plan.usd > 0 ? formatUsd(cost * usdPerCredit(plan)) : null;
  const over = !simulated && creditsLeft !== null && cost > creditsLeft;
  const usedPct = creditsLeft !== null ? Math.min(100, (cost / Math.max(creditsLeft, 1)) * 100) : 0;

  return (
    <section className="filters" aria-label="Filtros de búsqueda">
      <div className="filter-grid">
        {primary.map((node, i) => (
          <div key={i}>{node}</div>
        ))}
      </div>

      {showMore && (
        <div className="filter-grid more" id="more-filters">
          {secondary.map((node, i) => (
            <div key={i}>{node}</div>
          ))}
        </div>
      )}

      <div className="filters-foot">
        <div className="chips" aria-label="Filtros activos">
          {preset && (
            <span className="chip code">
              <b>{preset.code}</b>
              {preset.name}
            </span>
          )}
          {chips.length === 0 && !preset && <span className="cell-sub">Sin filtros de lista activos.</span>}
          {chips.map((c) => (
            <span className="chip" key={c.id}>
              <b>{c.group}</b>
              {c.label}
              <button type="button" aria-label={`Quitar ${c.label}`} onClick={c.onRemove}>
                <Close size={12} />
              </button>
            </span>
          ))}
        </div>
        <button type="button" className="text-button" aria-expanded={showMore} aria-controls="more-filters" onClick={() => setShowMore((s) => !s)}>
          <Sliders />
          {showMore ? 'Menos filtros' : `Más filtros${secondaryActive ? ` (${secondaryActive})` : ''}`}
        </button>
        <button type="button" className="text-button" onClick={onReset}>
          <Reset />
          Restablecer
        </button>
      </div>

      {hasPlatformFilter && (
        <p className="filter-note">
          <Info />
          TheirStack registra cada oferta con la primera fuente donde la encontró: filtrar por plataforma deja fuera las que vio antes en otro sitio.
        </p>
      )}

      <div className="filters-foot">
        <button type="button" className="text-button" onClick={onShowRequest}>
          <Code />
          Ver cuerpo de la solicitud
        </button>
        <button type="button" className="text-button" onClick={onShowParams}>
          <ListTable />
          Parámetros de búsqueda
        </button>
        <button type="button" className="text-button" onClick={onShowFields}>
          <Columns />
          Campos disponibles{fieldCount !== null ? ` (${fieldCount})` : ''}
        </button>
        {overrideCount > 0 && (
          <button type="button" className="chip code chip-button" onClick={onShowParams}>
            <b>Manual</b>
            {overrideCount} {overrideCount === 1 ? 'parámetro' : 'parámetros'}
          </button>
        )}
        <span style={{ flex: 1 }} />
        <div className="run">
          {dataMode === 'examples' && <ScenarioPicker scenarios={scenarios} value={scenarioId} onChange={onScenario} />}
          {dataMode === 'synthetic' && <SyntheticLine count={syntheticCount} disabled={!syntheticReady || loading} onRegenerate={onRegenerate} />}
          <div className="meter-col">
            <div className={`meter${over ? ' over' : ''}`} id="live-off-note" aria-live="polite">
              {simulated ? (
                <>
                  <strong>{simulationMarker(dataMode === 'synthetic')}:</strong> no consume créditos. Una búsqueda real usaría hasta <strong>{cost.toLocaleString('es-PE')} créditos</strong> ({perRecord} por {unit})
                  {money ? <> · ≈ {money}</> : null}
                </>
              ) : liveDisabled ? (
                <>
                  La búsqueda en vivo necesita tu clave de acceso.{' '}
                  <button type="button" className="text-button" onClick={onOpenSettings}>
                    Agrega tu clave en Configuración.
                  </button>
                </>
              ) : over ? (
                <>
                  Pide <strong>{cost.toLocaleString('es-PE')}</strong> créditos pero quedan <strong>{creditsLeft?.toLocaleString('es-PE')}</strong>. Baja la cantidad de resultados.
                </>
              ) : (
                <>
                  Usará hasta <strong>{cost.toLocaleString('es-PE')} créditos</strong> ({perRecord} por {unit})
                  {money ? <> · ≈ {money}</> : <span className="meter-sub">Sin costo en dinero: usa créditos del plan gratuito</span>}
                  {creditsLeft !== null && <span className="meter-sub">Disponibles: {creditsLeft.toLocaleString('es-PE')} créditos</span>}
                </>
              )}
              {!simulated && !liveDisabled && creditsLeft !== null && (
                <div className="capacity" aria-hidden="true">
                  <i style={{ width: `${100 - usedPct}%` }} />
                  <i className="cost" style={{ width: `${usedPct}%` }} />
                </div>
              )}
            </div>
            <div className="plan-pick">
              <SingleCombo label="Precio de referencia" value={plan.id} options={PRICING_PLAN_OPTIONS} onChange={onPlan} />
            </div>
          </div>
          <button
            type="button"
            className="primary"
            onClick={onRun}
            disabled={loading || (dataMode === 'examples' ? scenarios.length === 0 : dataMode === 'synthetic' ? !syntheticReady : over || liveDisabled)}
            aria-describedby={!simulated && liveDisabled ? 'live-off-note' : undefined}
            title={!simulated && liveDisabled ? 'Agrega tu clave en Configuración para usar la búsqueda en vivo' : undefined}
          >
            {loading ? <span className="loader" aria-hidden="true"><i /><i /><i /></span> : <Play />}
            {loading ? 'Buscando…' : 'Ejecutar búsqueda'}
          </button>
        </div>
      </div>
    </section>
  );
}

function TotalToggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="field">
      <span className="field-label">Conteo total</span>
      <label className="toggle-field">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        Calcular total (más lento)
      </label>
    </div>
  );
}
