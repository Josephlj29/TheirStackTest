import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { getHistory } from '../../api/history';
import { formatCredits } from '../../lib/batch/estimate';
import { LOOKUP_LABEL, METHOD_LABEL, PROVIDER_LABEL, RESULT_LABEL } from '../../lib/batch/labels';
import { COUNTRY_LABEL, maskEmail, maskPhone } from '../../lib/batch/normalize';
import { summarizeProfile } from '../../lib/batch/profile';
import { buildCsv, buildReport, exportRows, type CompletenessField, type GroupRate } from '../../lib/batch/report';
import type { AttemptRecord, CountryCode, Lead, LeadMeta, LeadOutcome, ProviderCode, ResultCode } from '../../lib/batch/types';
import { PROVIDER_CODES, PROVIDER_METHODS } from '../../lib/batch/config';
import { LOOKUP_METHODS } from '../../lib/batch/types';
import type { Bucket } from '../../lib/classify';
import { BarFigure, Fuente } from '../Figures';
import { Download, Eye, EyeOff } from '../Icons';
import { GenericResult } from '../GenericResult';
import { Sheet } from '../Sheet';
import { downloadText } from './SampleStep';

interface Props {
  title: string;
  /** Stamp next to the title ("Simulación"); null for real data. */
  stamp: string | null;
  /** The "Fuente" line under every figure. */
  fuente: string;
  metas: LeadMeta[];
  outcomes: LeadOutcome[];
  attempts: AttemptRecord[];
  providerIds: ProviderCode[];
  /** The leads, by IdOportunidad; only a run that just finished has them (they hold contact data, in memory). */
  leads: Map<number, Lead> | null;
  /** Whether accepting a candidate fetches the full profile (and uses credits), per provider. */
  acceptFetches: (providerId: ProviderCode) => boolean;
  onAccept?: (providerId: ProviderCode, idOportunidad: number, index: number) => Promise<void>;
  onDiscard?: (providerId: ProviderCode, idOportunidad: number) => void;
  /** Extra block under the heading, for saved lotes. */
  note?: ReactNode;
  filename: string;
  /** Saved lotes can also be exported as the JSON file that "Importar" in Configuración reads. */
  onExportJson?: () => void;
}

const COMPLETENESS_LABEL: Record<CompletenessField, string> = {
  headline: 'Titular',
  currentJob: 'Cargo actual',
  experience: 'Experiencia laboral',
  education: 'Educación',
  skills: 'Habilidades',
  location: 'Ubicación',
};

const pct = (rate: number) => Math.round(rate * 100);

function groupBuckets(groups: GroupRate[]): Bucket[] {
  return groups.map((g) => ({ key: g.key, label: `${g.label} (${g.total})`, count: pct(g.rate) }));
}

export function ResultsStep({ title, stamp, fuente, metas, outcomes, attempts, providerIds, leads, acceptFetches, onAccept, onDiscard, note, filename, onExportJson }: Props) {
  const [openLead, setOpenLead] = useState<number | null>(null);
  const report = useMemo(() => buildReport(metas, outcomes, providerIds), [metas, outcomes, providerIds]);
  const metaById = useMemo(() => new Map(metas.map((m) => [m.idOportunidad, m])), [metas]);
  const review = outcomes.filter((o) => o.result === 'requiere_revision');

  // ---------- Figures ----------
  const matchByProvider: Bucket[] = report.providers.map((p) => ({ key: p.providerId, label: `${PROVIDER_LABEL[p.providerId]} (${p.total})`, count: pct(p.matchRate) }));
  const byMethod: Bucket[] = report.providers.flatMap((p) => LOOKUP_METHODS.filter((m) => p.byMethod[m] > 0 || (m !== 'linkedin' && PROVIDER_METHODS[p.providerId].includes(m))).map((m) => ({ key: `${p.providerId}-${m}`, label: `${PROVIDER_LABEL[p.providerId]} · ${LOOKUP_LABEL[m]}`, count: p.byMethod[m] })));
  const resultTotals: Bucket[] = (['encontrado', 'requiere_revision', 'no_encontrado', 'error', 'omitido'] as ResultCode[]).map((r) => ({
    key: r,
    label: RESULT_LABEL[r],
    count: report.providers.reduce((s, p) => s + p.counts[r], 0),
  }));
  const credits: Bucket[] = report.providers.map((p) => ({ key: p.providerId, label: PROVIDER_LABEL[p.providerId], count: Math.round(p.credits * 100) / 100 }));
  const perFound = report.providers.map((p) => `${PROVIDER_LABEL[p.providerId]} ${p.creditsPerFound === null ? 'sin perfiles encontrados' : `${formatCredits(p.creditsPerFound)} cr. por perfil`}`).join(' · ');

  // ---------- Results table ----------
  interface Row {
    meta: LeadMeta;
    by: Partial<Record<ProviderCode, LeadOutcome>>;
  }
  const rows = useMemo<Row[]>(() => metas.filter((m) => outcomes.some((o) => o.idOportunidad === m.idOportunidad)).map((meta) => ({ meta, by: Object.fromEntries(outcomes.filter((o) => o.idOportunidad === meta.idOportunidad).map((o) => [o.providerId, o])) })), [metas, outcomes]);

  const exportCsv = () => {
    const text = buildCsv(exportRows(metas, outcomes));
    downloadText(filename, text);
  };

  return (
    <>
      <header className="batch-results-head">
        <div>
          <h2>
            {title}
            {stamp && <span className="sample-flag">{stamp}</span>}
          </h2>
          <p>
            {report.total.toLocaleString('es-PE')} leads procesados · {report.anyFound.toLocaleString('es-PE')} encontrados por al menos un proveedor
            {review.length > 0 ? ` · ${review.length} por revisar` : ''}
          </p>
        </div>
        <div className="batch-results-actions">
          <button type="button" className="secondary" onClick={exportCsv} disabled={outcomes.length === 0}>
            <Download />
            Exportar CSV
          </button>
          {onExportJson && (
            <button type="button" className="secondary" onClick={onExportJson}>
              <Download />
              Exportar JSON
            </button>
          )}
        </div>
      </header>
      {note}

      <section className="figures" aria-label="Resumen de resultados">
        <BarFigure number={1} title="Coincidencias por proveedor" wideLabels buckets={matchByProvider} fuente={fuente} suffix=" %" scaleMax={100} />
        <BarFigure number={2} title="Encontrados por método" buckets={byMethod} fuente={fuente} maxRows={8} wideLabels />
        <BarFigure number={3} title="Coincidencias por país" wideLabels buckets={groupBuckets(report.byCountry)} fuente={`${fuente}; al menos un proveedor`} suffix=" %" scaleMax={100} />
      </section>
      <section className="figures" aria-label="Resumen de resultados, continuación">
        <BarFigure number={4} title="Coincidencias por segmento" wideLabels buckets={groupBuckets(report.bySegment)} fuente={`${fuente}; al menos un proveedor`} suffix=" %" scaleMax={100} />
        <BarFigure number={5} title="Créditos usados" buckets={credits} fuente={`${fuente}. ${perFound}`} suffix=" cr." />
        <BarFigure number={6} title="Resultado de cada búsqueda" buckets={resultTotals} fuente={fuente} />
      </section>

      <section className="cuadro batch-cuadro" aria-labelledby="completeness-title">
        <div className="cuadro-head">
          <div>
            <h2 id="completeness-title">
              <span className="num">Cuadro 1.</span> Qué tan completos vienen los perfiles encontrados
            </h2>
            <p className="meta">Porcentaje de perfiles encontrados que traen cada dato.</p>
          </div>
        </div>
        {report.providers.every((p) => p.completeness === null) ? (
          <p className="cell-sub batch-empty">
            {leads === null
              ? 'Este resumen no carga las fichas guardadas. Para consultar una ficha registrada, selecciona «Ver ficha» y luego «Ver perfil». No se vuelve a consultar al proveedor.'
              : 'Todavía no hay fichas completas en esta sesión para medir su completitud.'}
          </p>
        ) : (
          <div className="table-scroll">
            <table>
              <caption className="sr-only">Completitud de los perfiles encontrados</caption>
              <thead>
                <tr>
                  <th>
                    <span className="th">Dato</span>
                  </th>
                  {report.providers.map((p) => (
                    <th key={p.providerId} className="num">
                      <span className="th">
                        {PROVIDER_LABEL[p.providerId]} ({p.profilesWithData})
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(Object.keys(COMPLETENESS_LABEL) as CompletenessField[]).map((f) => (
                  <tr key={f}>
                    <td>{COMPLETENESS_LABEL[f]}</td>
                    {report.providers.map((p) => {
                      const c = p.completeness?.[f];
                      return (
                        <td key={p.providerId} className="num">
                          {p.completeness === null ? '—' : c ? `${pct(c.rate)} %` : 'No disponible'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="cuadro-foot">
          <Fuente text={fuente} />
        </div>
      </section>

      <section className="cuadro batch-cuadro" aria-labelledby="results-title">
        <div className="cuadro-head">
          <div>
            <h2 id="results-title">
              <span className="num">Cuadro 2.</span> Resultado de cada lead
            </h2>
            <p className="meta">Haz clic en una fila para ver cada intento y abrir el perfil encontrado.</p>
          </div>
        </div>
        <div className="table-scroll batch-table">
          <table>
            <caption className="sr-only">Resultado de cada lead por proveedor</caption>
            <thead>
              <tr className="group-row">
                <th colSpan={3}>
                  <span className="th">
                    <span className="sr-only">Lead</span>
                  </span>
                </th>
                {providerIds.map((id) => (
                  <th key={id} colSpan={4} className="group-start group-name">
                    <span className="th">{PROVIDER_LABEL[id]}</span>
                  </th>
                ))}
                <th rowSpan={2}>
                  <span className="th">
                    <span className="sr-only">Acciones</span>
                  </span>
                </th>
              </tr>
              <tr>
                {['IdOportunidad', 'País', 'Segmento'].map((h, i) => (
                  <th key={h} className={i === 0 ? 'num' : undefined}>
                    <span className="th">{h}</span>
                  </th>
                ))}
                {providerIds.flatMap((id) =>
                  ['Resultado', 'Método', 'Confianza', 'Créditos'].map((h, i) => (
                    <th key={`${id}-${h}`} className={`${i === 0 ? 'group-start ' : ''}${i >= 2 ? 'num' : ''}`.trim() || undefined}>
                      <span className="th">{h}</span>
                    </th>
                  )),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.meta.idOportunidad}
                  tabIndex={0}
                  onClick={() => setOpenLead(r.meta.idOportunidad)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setOpenLead(r.meta.idOportunidad);
                    }
                  }}
                >
                  <td className="num">{r.meta.idOportunidad}</td>
                  <td>{r.meta.country ?? '—'}</td>
                  <td>{r.meta.segment ?? '—'}</td>
                  {providerIds.flatMap((id) => {
                    const o = r.by[id];
                    return [
                      <td key={`${id}-r`} className="group-start">
                        {o ? <ResultTag outcome={o} /> : '—'}
                      </td>,
                      <td key={`${id}-m`}>{o?.method ? METHOD_LABEL[o.method] : '—'}</td>,
                      <td key={`${id}-c`} className="num">
                        {o && o.confidence !== null ? o.confidence.toFixed(2) : '—'}
                      </td>,
                      <td key={`${id}-k`} className="num">
                        {o ? formatCredits(o.credits) : '—'}
                      </td>,
                    ];
                  })}
                  <td>
                    <button
                      type="button"
                      className="row-action"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenLead(r.meta.idOportunidad);
                      }}
                    >
                      Ver ficha
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="cuadro-foot">
          <Fuente text={fuente} />
        </div>
      </section>

      <ReviewQueue review={review} leads={leads} metaById={metaById} acceptFetches={acceptFetches} onAccept={onAccept} onDiscard={onDiscard} />

      {openLead !== null && (
        <LeadSheet idOportunidad={openLead} meta={metaById.get(openLead) ?? null} outcomes={outcomes.filter((o) => o.idOportunidad === openLead)} attempts={attempts.filter((a) => a.idOportunidad === openLead)} onClose={() => setOpenLead(null)} />
      )}
    </>
  );
}


function ResultTag({ outcome }: { outcome: LeadOutcome }) {
  const strong = outcome.result === 'encontrado';
  const bad = outcome.result === 'error';
  return (
    <span className={`tag${strong ? ' strong' : ''}${bad ? ' bad' : ''}`} title={outcome.reason ?? undefined}>
      {RESULT_LABEL[outcome.result]}
      {outcome.manuallyReviewed && ' · a mano'}
    </span>
  );
}

// ---------- Lead detail ----------

function LeadSheet({ idOportunidad, meta, outcomes, attempts, onClose }: { idOportunidad: number; meta: LeadMeta | null; outcomes: LeadOutcome[]; attempts: AttemptRecord[]; onClose: () => void }) {
  const [profileOf, setProfileOf] = useState<LeadOutcome | null>(null);
  return (
    <Sheet wide title={`Lead N.º ${idOportunidad}`} subtitle={[meta?.country ? COUNTRY_LABEL[meta.country] : null, meta?.segment].filter(Boolean).join(' · ') || undefined} onClose={onClose}>
      {[...outcomes].sort((a, b) => PROVIDER_CODES.indexOf(a.providerId) - PROVIDER_CODES.indexOf(b.providerId)).map((o) => {
        const mine = attempts.filter((a) => a.providerId === o.providerId).sort((a, b) => a.position - b.position);
        const hasProfile = o.profile !== null || o.idConsulta !== null;
        return (
          <section className="sheet-section" key={o.providerId}>
            <h3>{PROVIDER_LABEL[o.providerId]}</h3>
            <dl className="facts">
              <div className="fact">
                <dt>Resultado</dt>
                <dd>
                  {RESULT_LABEL[o.result]}
                  {o.manuallyReviewed && <span className="cell-sub">Decidido a mano</span>}
                </dd>
              </div>
              <div className="fact">
                <dt>Método</dt>
                <dd className={o.method ? undefined : 'empty'}>{o.method ? METHOD_LABEL[o.method] : 'Sin dato'}</dd>
              </div>
              <div className="fact">
                <dt>Confianza</dt>
                <dd className={o.confidence === null ? 'empty' : undefined}>{o.confidence === null ? 'Sin dato' : o.confidence.toFixed(2)}</dd>
              </div>
              <div className="fact">
                <dt>Créditos</dt>
                <dd>{formatCredits(o.credits)}</dd>
              </div>
              <div className="fact wide">
                <dt>Motivo</dt>
                <dd className={o.reason ? undefined : 'empty'}>{o.reason ?? 'Sin dato'}</dd>
              </div>
              <div className="fact wide">
                <dt>Perfil</dt>
                <dd className={o.profileUrl ? undefined : 'empty'}>{o.profileUrl ?? 'Sin dato'}</dd>
              </div>
            </dl>
            {hasProfile && (
              <p className="batch-sheet-actions">
                <button type="button" className="secondary" onClick={() => setProfileOf(o)}>
                  Ver perfil
                </button>
              </p>
            )}
            {mine.length > 0 && (
              <div className="table-scroll batch-attempts">
                <table>
                  <caption className="sr-only">Intentos de {PROVIDER_LABEL[o.providerId]}</caption>
                  <thead>
                    <tr>
                      {['Paso', 'Método', 'Resultado', 'Créditos', 'Código'].map((h, i) => (
                        <th key={h} className={i === 0 || i === 3 || i === 4 ? 'num' : undefined}>
                          <span className="th">{h}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {mine.map((a) => (
                      <tr key={a.position}>
                        <td className="num">{a.position}</td>
                        <td>{METHOD_LABEL[a.method]}</td>
                        <td>{RESULT_LABEL[a.result]}</td>
                        <td className="num">{formatCredits(a.credits)}{a.creditsEstimated && a.credits > 0 ? ' (est.)' : ''}</td>
                        <td className="num">{a.httpCode ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}
      {profileOf && <ProfileSheet outcome={profileOf} onClose={() => setProfileOf(null)} />}
    </Sheet>
  );
}

/** The found profile in the classified view; a saved lote fetches it from the test database. */
function ProfileSheet({ outcome, onClose }: { outcome: LeadOutcome; onClose: () => void }) {
  const [data, setData] = useState<unknown>(outcome.profile);
  const [state, setState] = useState<'ready' | 'loading' | 'missing'>(outcome.profile !== null ? 'ready' : 'loading');
  useEffect(() => {
    if (outcome.profile !== null || outcome.idConsulta === null) {
      if (outcome.profile === null) setState('missing');
      return;
    }
    let live = true;
    void getHistory(outcome.idConsulta).then((res) => {
      if (!live) return;
      if (res.status === 'ok') {
        setData(res.item.respuesta);
        setState('ready');
      } else setState('missing');
    });
    return () => {
      live = false;
    };
  }, [outcome]);
  const summary = state === 'ready' ? summarizeProfile(outcome.providerId, data) : null;
  return (
    <Sheet wide title={summary?.name ?? 'Perfil encontrado'} subtitle={`${PROVIDER_LABEL[outcome.providerId]} · lead N.º ${outcome.idOportunidad}`} onClose={onClose}>
      {state === 'loading' && <p className="cell-sub">Leyendo el perfil guardado…</p>}
      {state === 'missing' && <p className="cell-sub">No se pudo leer el perfil. Si el lote no se guardó, solo está disponible mientras no cierres esta pestaña.</p>}
      {state === 'ready' && <GenericResult data={data} />}
    </Sheet>
  );
}

// ---------- Review queue ----------

interface ReviewProps {
  review: LeadOutcome[];
  leads: Map<number, Lead> | null;
  metaById: Map<number, LeadMeta>;
  acceptFetches: (providerId: ProviderCode) => boolean;
  onAccept?: (providerId: ProviderCode, idOportunidad: number, index: number) => Promise<void>;
  onDiscard?: (providerId: ProviderCode, idOportunidad: number) => void;
}

function ReviewQueue({ review, leads, metaById, acceptFetches, onAccept, onDiscard }: ReviewProps) {
  const [showData, setShowData] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  if (review.length === 0) return null;
  const canDecide = leads !== null && onAccept !== undefined && onDiscard !== undefined;

  return (
    <section className="cuadro batch-cuadro" aria-labelledby="review-title">
      <div className="cuadro-head">
        <div>
          <h2 id="review-title">
            <span className="num">Cuadro 3.</span> Coincidencias por revisar ({review.length})
          </h2>
          <p className="meta">
            {canDecide
              ? 'Compara cada candidato con los datos del lead y acepta el correcto, o descártalos todos. Aceptar trae el perfil completo si está activado, y eso puede usar créditos.'
              : 'Estas coincidencias quedaron por revisar. Solo se pueden resolver en la sesión que ejecutó el lote.'}
          </p>
        </div>
        {canDecide && (
          <button type="button" className="text-button" aria-pressed={showData} onClick={() => setShowData((v) => !v)}>
            {showData ? <EyeOff /> : <Eye />}
            {showData ? 'Ocultar datos' : 'Mostrar datos'}
          </button>
        )}
      </div>

      <div className="batch-review">
        {review.map((o) => {
          const lead = leads?.get(o.idOportunidad) ?? null;
          const key = `${o.providerId}-${o.idOportunidad}`;
          const meta = metaById.get(o.idOportunidad);
          return (
            <div className="batch-review-item" key={key}>
              <h3>
                {PROVIDER_LABEL[o.providerId]} · lead N.º {o.idOportunidad}
                {o.method && <span className="cell-sub"> · encontrado por {METHOD_LABEL[o.method].toLowerCase()}</span>}
              </h3>
              <p className="cell-sub">{o.reason}</p>
              {canDecide && lead && o.candidates.length > 0 ? (
                <div className="table-scroll">
                  <table className="compare">
                    <caption className="sr-only">Comparación del lead con sus candidatos</caption>
                    <thead>
                      <tr>
                        <th>
                          <span className="th">Dato</span>
                        </th>
                        <th>
                          <span className="th">Lead</span>
                        </th>
                        {o.candidates.map((_, i) => (
                          <th key={i}>
                            <span className="th">Candidato {i + 1}</span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <CompareRow label="Nombre" lead={[lead.firstName, lead.lastName, lead.secondLastName].filter(Boolean).join(' ') || '—'} cands={o.candidates.map((c) => c.candidate.name ?? '—')} />
                      <CompareRow label="País" lead={lead.country ? COUNTRY_LABEL[lead.country] : '—'} cands={o.candidates.map((c) => (typeof c.candidate.country === 'string' ? (COUNTRY_LABEL[c.candidate.country as CountryCode] ?? c.candidate.country) : '—'))} />
                      <CompareRow label="Empresa" lead={lead.company || '—'} cands={o.candidates.map((c) => summarizeProfile(o.providerId, c.candidate.profile).company ?? c.candidate.companies[0] ?? '—')} />
                      <CompareRow label="Cargo o titular" lead={lead.jobTitle || '—'} cands={o.candidates.map((c) => summarizeProfile(o.providerId, c.candidate.profile).currentJob ?? c.candidate.headline ?? '—')} />
                      <CompareRow label="Celular" lead={lead.phone ? (showData ? lead.phone : maskPhone(lead.phone)) : '—'} cands={o.candidates.map(() => '—')} muted />
                      <CompareRow label="Email" lead={lead.email ? (showData ? lead.email : maskEmail(lead.email)) : '—'} cands={o.candidates.map(() => '—')} muted />
                      <CompareRow label="Parecido del nombre" lead="" cands={o.candidates.map((c) => (c.nameSimilarity === null ? 'Sin dato' : `${pct(c.nameSimilarity)} %`))} />
                      <CompareRow label="Confianza" lead="" cands={o.candidates.map((c) => c.confidence.toFixed(2))} />
                      <tr>
                        <th scope="row" className="row-label">
                          Perfil
                        </th>
                        <td />
                        {o.candidates.map((c, i) => (
                          <td key={i}>
                            {c.candidate.profileUrl ? (
                              <a href={c.candidate.profileUrl} target="_blank" rel="noreferrer noopener">
                                Abrir
                              </a>
                            ) : (
                              '—'
                            )}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <th scope="row" className="row-label">
                          Decisión
                        </th>
                        <td>
                          <button type="button" className="text-button" disabled={busy === key} onClick={() => onDiscard?.(o.providerId, o.idOportunidad)}>
                            Descartar todos
                          </button>
                        </td>
                        {o.candidates.map((_, i) => (
                          <td key={i}>
                            <button
                              type="button"
                              className="secondary"
                              disabled={busy === key}
                              title={acceptFetches(o.providerId) ? 'Trae el perfil completo' : undefined}
                              onClick={() => {
                                setBusy(key);
                                void onAccept?.(o.providerId, o.idOportunidad, i).finally(() => setBusy(null));
                              }}
                            >
                              {busy === key ? 'Aceptando…' : 'Aceptar'}
                            </button>
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="cell-sub">
                  {meta?.country ? COUNTRY_LABEL[meta.country] : 'Sin país'}
                  {o.profileUrl ? ` · ${o.profileUrl}` : ''}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function CompareRow({ label, lead, cands, muted }: { label: string; lead: string; cands: string[]; muted?: boolean }) {
  return (
    <tr className={muted ? 'muted' : undefined}>
      <th scope="row" className="row-label">
        {label}
      </th>
      <td>{lead}</td>
      {cands.map((c, i) => (
        <td key={i}>{c}</td>
      ))}
    </tr>
  );
}
