import type { Bucket } from '../lib/classify';

interface FigureProps {
  number: number;
  title: string;
  buckets: Bucket[];
  fuente: string;
  onSource: () => void;
  empty?: string;
}

export function BarFigure({ number, title, buckets, fuente, onSource, empty = 'Sin datos en este resultado.' }: FigureProps) {
  const max = Math.max(1, ...buckets.map((b) => b.count));
  const rows = buckets.slice(0, 5);
  return (
    <figure className="figure" aria-labelledby={`fig-${number}`}>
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
              <span className="n">{b.count}</span>
            </li>
          ))}
        </ol>
      )}
      <Fuente text={fuente} onSource={onSource} />
    </figure>
  );
}

export function Fuente({ text, onSource }: { text: string; onSource: () => void }) {
  return (
    <p className="fuente">
      <span>Fuente: {text}.</span>
      <button type="button" onClick={onSource}>
        Ver solicitud y JSON
      </button>
    </p>
  );
}
