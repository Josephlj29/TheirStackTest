import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { Option } from '../lib/options';
import { Check, ChevronDown } from './Icons';

interface SingleProps<T extends string | number> {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
}

/** Single choice: a native select, so keyboard and screen readers behave as expected. */
export function SingleCombo<T extends string | number>({ label, value, options, onChange }: SingleProps<T>) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="control-wrap">
        <select
          id={id}
          className="control has-value"
          value={String(value)}
          onChange={(e) => {
            const raw = e.target.value;
            const match = options.find((o) => String(o.value) === raw);
            if (match) onChange(match.value);
          }}
        >
          {options.map((o) => (
            <option key={String(o.value)} value={String(o.value)}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown className="chevron" />
      </div>
    </div>
  );
}

interface MultiProps {
  label: string;
  values: string[];
  options: Option[];
  onChange: (values: string[]) => void;
  placeholder?: string;
}

/** Multiple choice: a button that opens a checkbox listbox. */
export function MultiCombo({ label, values, options, onChange, placeholder = 'Cualquiera' }: MultiProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const labelId = useId();
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    listRef.current?.focus();
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const toggle = (v: string) => onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);

  const selectedLabels = options.filter((o) => values.includes(o.value)).map((o) => o.label);
  const summary =
    selectedLabels.length === 0
      ? null
      : selectedLabels.length <= 2
        ? selectedLabels.join(', ')
        : `${selectedLabels[0]} y ${selectedLabels.length - 1} más`;

  const onListKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, options.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      toggle(options[active].value);
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div className="field" ref={wrapRef}>
      <span className="field-label" id={labelId}>
        {label}
      </span>
      <div className="control-wrap">
        <button
          type="button"
          className={`control${values.length ? ' has-value' : ''}`}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-labelledby={labelId}
          aria-controls={open ? listId : undefined}
          onClick={() => setOpen((o) => !o)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
            }
          }}
        >
          <span className={`value${summary ? '' : ' placeholder'}`}>{summary ?? placeholder}</span>
          {values.length > 2 && <span className="count-badge">{values.length}</span>}
        </button>
        <ChevronDown className="chevron" />
        {open && (
          <div
            className="listbox"
            role="listbox"
            id={listId}
            aria-multiselectable="true"
            aria-labelledby={labelId}
            aria-activedescendant={`${listId}-${active}`}
            tabIndex={-1}
            ref={listRef}
            onKeyDown={onListKey}
          >
            <div className="listbox-actions">
              <button type="button" className="text-button" onClick={() => onChange(options.map((o) => o.value))}>
                Todos
              </button>
              <button type="button" className="text-button" onClick={() => onChange([])}>
                Limpiar
              </button>
            </div>
            {options.map((o, i) => {
              const selected = values.includes(o.value);
              return (
                <div
                  key={o.value}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={selected}
                  className={`option${i === active ? ' active' : ''}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => toggle(o.value)}
                >
                  <span className="check">{selected && <Check />}</span>
                  {o.label}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
