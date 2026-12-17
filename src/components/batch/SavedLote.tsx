import { useEffect, useMemo, useState } from 'react';
import { obtenerLote, type LoteDetalle } from '../../api/batch';
import { PROVIDER_CODES } from '../../lib/batch/config';
import { buildLoteExport } from '../../lib/storage/exchange';
import { STATE_LABEL } from '../../lib/batch/labels';
import type { AttemptRecord, LeadMeta, LeadOutcome, ProviderCode } from '../../lib/batch/types';
import { formatSavedAt } from '../HistoryBar';
import { Info } from '../Icons';
import { ResultsStep } from './ResultsStep';
import { downloadText } from './SampleStep';

type Load = { state: 'loading' } | { state: 'error' } | { state: 'ready'; detalle: LoteDetalle };

function slug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** A lote read back from this browser: its saved results, without profiles in memory and without candidates to review. */
export function SavedLote({ id }: { id: number }) {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [exportFailed, setExportFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setLoad({ state: 'loading' });
    void obtenerLote(id).then((res) => {
      if (!live) return;
      setLoad(res.status === 'ok' ? { state: 'ready', detalle: res.detalle } : { state: 'error' });
    });
    return () => {
      live = false;
    };
  }, [id, attempt]);

  const data = useMemo(() => {
    if (load.state !== 'ready') return null;
    const { registros, resultados, intentos } = load.detalle;
    const keyOf = new Map(registros.map((r) => [r.idRegistro, r.idOportunidad]));
    const metas: LeadMeta[] = registros.map((r) => ({ idOportunidad: r.idOportunidad, country: r.pais === 'PE' || r.pais === 'CO' || r.pais === 'MX' ? r.pais : null, segment: r.segmento }));
    const outcomes: LeadOutcome[] = resultados.flatMap((r) => {
      const idOportunidad = keyOf.get(r.idRegistro);
      return idOportunidad === undefined
        ? []
        : [
            {
              providerId: r.proveedor,
              idOportunidad,
              result: r.resultado,
              method: r.metodo,
              confidence: r.confianza,
              credits: r.credito,
              idConsulta: r.idConsulta,
              profileUrl: r.urlPerfil,
              profile: null,
              candidates: [],
              reason: null,
              manuallyReviewed: r.esRevisadoManual,
            } satisfies LeadOutcome,
          ];
    });
    const attempts: AttemptRecord[] = intentos.flatMap((i) => {
      const idOportunidad = keyOf.get(i.idRegistro);
      return idOportunidad === undefined
        ? []
        : [
            {
              providerId: i.proveedor,
              idOportunidad,
              method: i.metodo,
              result: i.resultado,
              position: i.posicion,
              candidateCount: i.candidatos,
              confidence: i.confianza,
              credits: i.credito,
              creditsEstimated: i.esCreditoEstimado,
              durationMs: i.duracionMs,
              httpCode: i.codigoHttp,
              errorText: i.errorTexto,
              idConsulta: i.idConsulta,
              profileUrl: i.urlPerfil,
              at: i.fecha,
            } satisfies AttemptRecord,
          ];
    });
    const providerIds: ProviderCode[] = PROVIDER_CODES.filter((p) => outcomes.some((o) => o.providerId === p));
    return { metas, outcomes, attempts, providerIds };
  }, [load]);

  if (load.state === 'loading') {
    return (
      <section className="state" role="status" aria-label="Cargando el lote">
        <div className="params-loading">
          <span className="skeleton" />
          <span className="skeleton" />
          <span className="skeleton" />
        </div>
      </section>
    );
  }
  if (load.state === 'error' || !data) {
    return (
      <section className="state error" role="alert">
        <h2>No se pudo leer el lote</h2>
        <p>No se pudo abrir lo guardado en este navegador. Inténtalo de nuevo.</p>
        <div className="actions">
          <button type="button" className="secondary" onClick={() => setAttempt((a) => a + 1)}>
            Reintentar
          </button>
        </div>
      </section>
    );
  }

  const { lote } = load.detalle;
  const exportJson = async () => {
    const doc = await buildLoteExport(lote.idLote).catch(() => null);
    setExportFailed(doc === null);
    if (doc) downloadText(`lote-${slug(lote.nombre) || lote.idLote}.json`, JSON.stringify(doc, null, 2), 'application/json');
  };
  const unfinished = lote.estado !== 'completado';
  return (
    <ResultsStep
      title={lote.nombre}
      stamp={lote.esSimulacion ? 'Simulación' : null}
      fuente={`Lote «${lote.nombre}», ${STATE_LABEL[lote.estado] ?? lote.estado}, ${formatSavedAt(lote.fechaCreacion)}`}
      metas={data.metas}
      outcomes={data.outcomes}
      attempts={data.attempts}
      providerIds={data.providerIds}
      leads={null}
      acceptFetches={() => false}
      filename={`lote-${slug(lote.nombre) || lote.idLote}.csv`}
      onExportJson={() => void exportJson()}
      note={
        <p className="notice">
          <Info />
          {exportFailed && 'No se pudo preparar el archivo JSON. Intenta de nuevo. '}
          {unfinished
            ? 'Este lote no terminó. Para continuarlo, vuelve a subir el mismo archivo de leads en un lote nuevo: los leads se reconocen por su IdOportunidad.'
            : 'Aquí se muestran los resultados e intentos que se pudieron guardar. Si se registró una ficha real, puedes abrirla desde «Ver ficha» → «Ver perfil» sin consultar al proveedor. No se guardan celulares, emails ni nombres de los leads. Para repetirlo, vuelve a subir el mismo archivo en un lote nuevo: los leads se reconocen por su IdOportunidad.'}
        </p>
      }
    />
  );
}
