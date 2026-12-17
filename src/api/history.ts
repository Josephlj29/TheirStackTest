// Saved consultas of this browser: what the history of Explorar and the preload of a saved answer read.

import type { ConsultaTipo } from '../providers/types';
import { listConsultas, readConsulta, type ConsultaDetail, type ConsultaItem, type ConsultaQuery } from '../lib/storage/consultas';

export type HistoryItem = ConsultaItem;
export type HistoryDetail = ConsultaDetail;

export type HistoryList = { status: 'ok'; items: HistoryItem[] } | { status: 'error' };
export type HistoryOne = { status: 'ok'; item: HistoryDetail } | { status: 'error' };

export interface HistoryQuery extends ConsultaQuery {
  tipo: ConsultaTipo;
}

export async function listHistory(q: HistoryQuery): Promise<HistoryList> {
  try {
    return { status: 'ok', items: await listConsultas(q) };
  } catch {
    return { status: 'error' };
  }
}

export async function getHistory(id: number): Promise<HistoryOne> {
  try {
    const item = await readConsulta(id);
    return item ? { status: 'ok', item } : { status: 'error' };
  } catch {
    return { status: 'error' };
  }
}
