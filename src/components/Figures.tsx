import type { Bucket } from '../lib/classify';

interface FigureProps {
  number: number;
  title: string;
  buckets: Bucket[];
  fuente: string;
  /** Opens the request behind the figure; without it the Fuente line has no action. */
  onSource?: () => void;
  empty?: string;
  /** Appended to every count, for example "%". */
  suffix?: string;
  /** Rows shown; the figures of the search results show 5. */
  maxRows?: number;
  /** Value that fills a whole bar (100 for percentages); defaults to the largest count. */
  scaleMax?: number;
  /** Gives the labels more room (long names such as "EnrichLayer · Celular"). */
  wideLabels?: boolean;
}

export function BarFigure({ number, title, buckets, fuente, onSource, empty = 'Sin datos en este resultado.', suffix = '', maxRows = 5, scaleMax, wideLabels }: FigureProps) {
  const max = scaleMax ?? Math.max(1, ...buckets.map((b) => b.count));
  const rows = buckets.slice(0, maxRows);
  return (
    <figure className={`figure${suffix ? ' has-suffix' : ''}${wideLabels ? ' wide-labels' : ''}`} aria-labelledby={`fig-${number}`}>
      <h2 id={`fig-${number}`}>
        <span className="num">Gráfico {number}.</span> {title}
      </h2>
      {rows.length === 0 ? (
        <p className="none">{empty}</p>
      ) : (
        <ol className="bars">
          {rows.map((b) => (
            <li className="bar-row" key={b.key}>
              <span className="label" title={b.label}>
                {b.label}
              </span>
              <span className="bar-track" aria-hidden="true">
                <span
                  className="bar-fill"
                  data-tone={b.count / max >= 0.75 ? 1 : b.count / max >= 0.4 ? 2 : 3}
                  style={{ width: `${(b.count / max) * 100}%`, display: 'block' }}
                />
              </span>
              <span className="n">
                {b.count}
                {suffix}
              </span>
            </li>
          ))}
        </ol>
      )}
      <Fuente text={fuente} onSource={onSource} />
    </figure>
  );
}

export function Fuente({ text, onSource }: { text: string; onSource?: () => void }) {
  return (
    <p className="fuente">
      <span>Fuente: {text}.</span>
      {onSource && (
        <button type="button" onClick={onSource}>
          Ver solicitud y JSON
        </button>
      )}
    </p>
  );
}
