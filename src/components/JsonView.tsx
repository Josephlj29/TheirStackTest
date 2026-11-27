import { useMemo, useState, type ReactNode } from 'react';
import { Check, Copy, Download } from './Icons';

/** Tokenises pretty-printed JSON into spans; no innerHTML, so values can never inject markup. */
function highlight(json: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false)\b|\bnull\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(json))) {
    if (m.index > last) out.push(json.slice(last, m.index));
    const [token, str, colon, bool] = m;
    let cls = 'j-num';
    if (str) cls = colon ? 'j-key' : 'j-str';
    else if (bool) cls = 'j-bool';
    else if (token === 'null') cls = 'j-null';
    out.push(
      <span key={i++} className={cls}>
        {str ?? token}
      </span>,
    );
    if (colon) out.push(colon);
    last = m.index + token.length;
  }
  out.push(json.slice(last));
  return out;
}

interface Props {
  value: unknown;
  filename?: string;
  short?: boolean;
  label: string;
  /** Plain text shown as-is (no JSON formatting or highlighting). */
  raw?: boolean;
}

export function JsonView({ value, filename = 'theirstack.json', short, label, raw }: Props) {
  const text = useMemo(() => (raw ? String(value) : JSON.stringify(value, null, 2) ?? 'null'), [value, raw]);
  const nodes = useMemo(() => (raw ? [text] : highlight(text)), [text, raw]);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="json-wrap">
      <div className="json-tools">
        <button type="button" className="secondary" onClick={copy} aria-live="polite">
          {copied ? <Check /> : <Copy />}
          {copied ? 'Copiado' : 'Copiar'}
        </button>
        <button type="button" className="secondary" onClick={download}>
          <Download />
          Descargar
        </button>
      </div>
      <pre className={`json${short ? ' short' : ''}`} tabIndex={0} aria-label={label}>
        <code>{nodes}</code>
      </pre>
    </div>
  );
}
