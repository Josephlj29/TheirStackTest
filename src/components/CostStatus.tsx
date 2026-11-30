import { simulationMarker } from '../lib/dataMode';
import type { Mode } from '../lib/filters';
import { CREDITS_PER_RECORD, formatUsd, usdPerCredit, type PricingPlan } from '../lib/pricing';
import type { SourceRecord } from './SourceSheet';

/** One-line cost of the search on screen: real charge when known, otherwise an estimate. */
export function CostStatus({ mode, source, plan }: { mode: Mode; source: SourceRecord; plan: PricingPlan }) {
  if (source.historical) return <p className="cost-status">Histórico: no consumió créditos ahora.</p>;
  if (source.simulated) return <p className="cost-status">{simulationMarker(source.synthetic)}: no consume créditos.</p>;

  const rows = source.rows ?? 0;
  const charged = source.creditsCharged ?? null;
  const left = source.creditsRemaining ?? null;
  const money = (credits: number) => (plan.usd > 0 ? ` ≈ ${formatUsd(credits * usdPerCredit(plan))}` : '');
  const remaining = left !== null ? ` · Te quedan ${left.toLocaleString('es-PE')} créditos` : '';

  if (charged === 0 || (charged === null && rows === 0)) {
    return <p className="cost-status">Esta búsqueda no consumió créditos.{remaining}</p>;
  }
  if (charged !== null) {
    return (
      <p className="cost-status">
        Esta consulta usó {charged.toLocaleString('es-PE')} créditos{money(charged)}
        {remaining}
      </p>
    );
  }
  const estimate = rows * CREDITS_PER_RECORD[mode];
  return (
    <p className="cost-status">
      Costo estimado: {estimate.toLocaleString('es-PE')} créditos{money(estimate)}
    </p>
  );
}
