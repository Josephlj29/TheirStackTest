// Client of the saved-consultas endpoints of the dev server (`/__historial`). The secret key never reaches the browser.

import type { ConsultaTipo } from '../providers/types';

export interface HistoryItem {
  idConsulta: number;
  tipo: ConsultaTipo;
  proveedor: string | null;
  preset: string | null;
  /** ISO timestamp of the original run. */
  fechaEjecucion: string;
  registros: number;
  procesada: boolean;
  /** Request that was sent: the POST body, or the parameters of a GET request. */
  cuerpo: unknown;
}

export interface HistoryDetail extends HistoryItem {
  respuesta: unknown;
  duracionMs: number | null;
}

export type HistoryList = { status: 'ok'; items: HistoryItem[] } | { status: 'not_configured' } | { status: 'error' };
export type HistoryOne = { status: 'ok'; item: HistoryDetail } | { status: 'not_configured' } | { status: 'error' };

export interface HistoryQuery {
  tipo: ConsultaTipo;
  /** Only consultas of this preset; omit for every preset. */
  preset?: string | null;
  dias?: number;
  limite?: number;
}

export async function listHistory(q: HistoryQuery): Promise<HistoryList> {
  const params = new URLSearchParams({ tipo: q.tipo });
  if (q.preset) params.set('preset', q.preset);
  if (q.dias) params.set('dias', String(q.dias));
  if (q.limite) params.set('limite', String(q.limite));
  try {
    const res = await fetch(`/__historial?${params.toString()}`, { headers: { Accept: 'application/json' } });
    const json = (await res.json()) as { ok?: boolean; error?: string; items?: HistoryItem[] };
    if (res.status === 503 || json.error === 'not_configured') return { status: 'not_configured' };
    if (!json.ok || !Array.isArray(json.items)) return { status: 'error' };
    return { status: 'ok', items: json.items };
  } catch {
    return { status: 'error' };
  }
}

export async function getHistory(id: number): Promise<HistoryOne> {
  try {
    const res = await fetch(`/__historial/${id}`, { headers: { Accept: 'application/json' } });
    const json = (await res.json()) as { ok?: boolean; error?: string; item?: HistoryDetail };
    if (res.status === 503 || json.error === 'not_configured') return { status: 'not_configured' };
    if (!json.ok || !json.item) return { status: 'error' };
    return { status: 'ok', item: json.item };
  } catch {
    return { status: 'error' };
  }
}
