import { useState } from 'react';
import type { ProviderDefinition } from '../providers/types';
import { ChevronDown } from './Icons';

function storageKey(provider: ProviderDefinition): string {
  return provider.methodNoteStorageKey ?? `integra-scraping-test:nota-metodologica:${provider.id}`;
}

function readOpen(provider: ProviderDefinition): boolean {
  try {
    return localStorage.getItem(storageKey(provider)) !== 'closed';
  } catch {
    return true;
  }
}

function writeOpen(provider: ProviderDefinition, open: boolean) {
  try {
    localStorage.setItem(storageKey(provider), open ? 'open' : 'closed');
  } catch {
    /* storage unavailable: the note still works, it just forgets its state */
  }
}

/** Collapsible methodological note of one provider; open on the first visit, then remembers the choice. */
export function MethodNote({ provider }: { provider: ProviderDefinition }) {
  const [open, setOpen] = useState(() => readOpen(provider));
  const { paragraphs, points } = provider.methodNote;

  return (
    <details
      className="method-note"
      open={open}
      onToggle={(e) => {
        const next = e.currentTarget.open;
        if (next !== open) {
          setOpen(next);
          writeOpen(provider, next);
        }
      }}
    >
      <summary>
        <ChevronDown className="chevron" />
        Nota metodológica
      </summary>
      <div className="method-body">
        {paragraphs.map((text) => (
          <p key={text}>{text}</p>
        ))}
        {points && points.length > 0 && (
          <ul>
            {points.map((p) => (
              <li key={p.label}>
                <b>{p.label}</b> {p.text}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
