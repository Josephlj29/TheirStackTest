import { useEffect, useRef, type ReactNode } from 'react';
import { Close } from './Icons';

interface Props {
  title: ReactNode;
  subtitle?: ReactNode;
  tabs?: { id: string; label: string }[];
  activeTab?: string;
  onTab?: (id: string) => void;
  onClose: () => void;
  /** Wider dialog for table-heavy content. */
  wide?: boolean;
  /** Small dialog for a short question (a confirmation). */
  narrow?: boolean;
  children: ReactNode;
}

/** Modal sheet built on the native <dialog>: focus trapping, Esc and the top layer come for free. */
export function Sheet({ title, subtitle, tabs, activeTab, onTab, onClose, wide, narrow, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    const previous = document.activeElement as HTMLElement | null;
    return () => previous?.focus?.();
  }, []);

  return (
    <dialog
      ref={ref}
      className={wide ? 'sheet wide' : narrow ? 'sheet narrow' : 'sheet'}
      aria-labelledby="sheet-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <header className="sheet-head">
        <div>
          <h2 id="sheet-title">{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar">
          <Close />
        </button>
      </header>
      {tabs && (
        <div className="sheet-tabs" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              className="tab"
              aria-selected={t.id === activeTab}
              onClick={() => onTab?.(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      <div className="sheet-body">{children}</div>
    </dialog>
  );
}
