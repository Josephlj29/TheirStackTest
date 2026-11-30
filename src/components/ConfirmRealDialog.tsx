import { useEffect, useRef, useState } from 'react';
import { Sheet } from './Sheet';

export interface RealRunSummary {
  providerName: string;
  /** What is about to run, in the tester's words ("Búsqueda de ofertas (P-01)"). */
  operation: string;
  /** Most credits the run can use; null when the provider does not say. */
  credits: number | null;
  /** Credits with thousands separators and the "créditos" word, ready to show. */
  creditsText: string | null;
  /** Estimated cost in dollars, when the reference plan has a price. */
  usd: string | null;
  /** Credits left on the account, when known. */
  balanceText: string | null;
}

interface Props {
  summary: RealRunSummary;
  /** `skipFuture` is true when the tester ticked "No volver a preguntar en esta sesión". */
  onConfirm: (skipFuture: boolean) => void;
  onCancel: () => void;
}

/** Asked before every real run: it spends credits of the provider's account. Esc and "Cancelar" leave without calling anything. */
export function ConfirmRealDialog({ summary, onConfirm, onCancel }: Props) {
  const [skip, setSkip] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);

  // The dialog opens after this effect runs, so focus waits a tick: the safe choice (Cancelar) gets the focus.
  useEffect(() => {
    const t = setTimeout(() => cancelRef.current?.focus(), 0);
    return () => clearTimeout(t);
  }, []);
  return (
    <Sheet narrow title="Esta prueba consume créditos" onClose={onCancel}>
      <dl className="facts confirm-facts">
        <div className="fact">
          <dt>Proveedor</dt>
          <dd>{summary.providerName}</dd>
        </div>
        <div className="fact">
          <dt>Qué se ejecuta</dt>
          <dd>{summary.operation}</dd>
        </div>
        <div className="fact">
          <dt>Costo estimado</dt>
          <dd className={summary.creditsText ? undefined : 'empty'}>
            {summary.creditsText ? `hasta ${summary.creditsText}` : 'El proveedor no lo indica'}
            {summary.usd && <span className="cell-sub">≈ {summary.usd}</span>}
          </dd>
        </div>
        <div className="fact">
          <dt>Saldo actual</dt>
          <dd className={summary.balanceText ? undefined : 'empty'}>{summary.balanceText ?? 'Sin dato'}</dd>
        </div>
      </dl>
      <p className="confirm-note">
        Los créditos se descuentan de la cuenta de {summary.providerName}. Las consultas sin resultados no se cobran.
      </p>
      <label className="toggle-field confirm-skip">
        <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} />
        No volver a preguntar en esta sesión
      </label>
      <div className="confirm-actions">
        <button ref={cancelRef} type="button" className="secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button type="button" className="primary" onClick={() => onConfirm(skip)}>
          Ejecutar y gastar créditos
        </button>
      </div>
    </Sheet>
  );
}
