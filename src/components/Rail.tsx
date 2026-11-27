import type { CreditBalance } from '../api/theirstack';
import { PRESETS, type Mode } from '../lib/filters';

interface Props {
  mode: Mode;
  activePreset: string | null;
  credits: CreditBalance | null;
  onMode: (m: Mode) => void;
  onPreset: (code: string) => void;
}

export function Rail({ mode, activePreset, credits, onMode, onPreset }: Props) {
  const presets = PRESETS.filter((p) => p.mode === mode);
  const leftPct = credits ? (credits.credits_left / Math.max(credits.credits, 1)) * 100 : 0;

  return (
    <aside className="rail" aria-label="Navegación">
      <div className="rail-brand">
        <strong>Scraping Test</strong>
        <span>Submódulo de Integra · BSG Institute</span>
      </div>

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

      {credits && (
        <div className="rail-credits">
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
        </div>
      )}
    </aside>
  );
}
