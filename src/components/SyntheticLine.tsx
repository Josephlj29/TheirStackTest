import { Reset } from './Icons';

interface Props {
  /** How many records the next run will invent. */
  count: number;
  disabled?: boolean;
  onRegenerate: () => void;
}

/** Synthetic mode: replaces the scenario picker. The records follow the filters; "Regenerar" asks for another sample. */
export function SyntheticLine({ count, disabled, onRegenerate }: Props) {
  return (
    <div className="scenario-col synthetic-line">
      <p className="synthetic-text">
        {count === 1 ? 'Se genera ' : 'Se generan '}
        <strong>{count.toLocaleString('es-PE')}</strong> {count === 1 ? 'registro' : 'registros'} según tus filtros.
      </p>
      <button type="button" className="text-button" disabled={disabled} onClick={onRegenerate}>
        <Reset />
        Regenerar
      </button>
    </div>
  );
}
