import { useId } from 'react';
import type { MockScenario } from '../lib/mock/scenarios';
import { ChevronDown } from './Icons';

interface Props {
  scenarios: MockScenario[];
  value: string;
  onChange: (id: string) => void;
}

/** Simulated mode: which documented situation the run answers with, and where that response comes from. */
export function ScenarioPicker({ scenarios, value, onChange }: Props) {
  const id = useId();
  const current = scenarios.find((s) => s.id === value) ?? scenarios[0];
  const helpId = `${id}-help`;
  return (
    <div className="scenario-col">
      <div className="field">
        <label htmlFor={id}>Escenario de respuesta</label>
        <div className="control-wrap">
          <select
            id={id}
            className="control has-value"
            value={current?.id ?? ''}
            disabled={scenarios.length === 0}
            aria-describedby={current ? helpId : undefined}
            onChange={(e) => onChange(e.target.value)}
          >
            {scenarios.length === 0 && <option value="">Cargando escenarios…</option>}
            {scenarios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <ChevronDown className="chevron" />
        </div>
      </div>
      {current && (
        <p className="scenario-help" id={helpId}>
          Fuente del escenario: {current.sourceLabel}.{current.note ? ` ${current.note}` : ''}
        </p>
      )}
    </div>
  );
}
