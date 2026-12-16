import { useRef, useState } from 'react';
import type { Bucket } from '../../lib/classify';
import { maskEmail, maskPhone } from '../../lib/batch/normalize';
import { demoSampleText, templateCsv, type SampleResult } from '../../lib/batch/sample';
import { BarFigure, Fuente } from '../Figures';
import { Download, Eye, EyeOff, Info, Upload } from '../Icons';

interface Props {
  sample: SampleResult | null;
  /** Where the sample came from ("Archivo leads.csv", "Filas pegadas", "Muestra de prueba"). */
  sourceLabel: string | null;
  onSample: (text: string, label: string) => void;
  onNext: () => void;
}

/** UTF-8 first; Excel's "CSV" is often Windows-1252, so a file that is not valid UTF-8 is read as that. */
async function readFileText(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export function downloadText(filename: string, text: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const PREVIEW_ROWS = 25;

function percentBuckets(coverage: SampleResult['coverage']): Bucket[] {
  return [
    { key: 'phone', label: 'Celular', count: Math.round(coverage.phone * 100) },
    { key: 'email', label: 'Email', count: Math.round(coverage.email * 100) },
    { key: 'name', label: 'Nombre', count: Math.round(coverage.name * 100) },
    { key: 'company', label: 'Empresa', count: Math.round(coverage.company * 100) },
    { key: 'linkedin', label: 'LinkedIn', count: Math.round(coverage.linkedin * 100) },
  ];
}

export function SampleStep({ sample, sourceLabel, onSample, onNext }: Props) {
  const [paste, setPaste] = useState('');
  const [showData, setShowData] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = (text: string, label: string) => {
    setShowData(false);
    onSample(text, label);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setReadError(null);
    try {
      load(await readFileText(file), `Archivo ${file.name}`);
    } catch {
      setReadError('No se pudo leer el archivo. Revisa que sea un CSV e inténtalo de nuevo.');
    }
  };

  const usable = sample !== null && sample.leads.length > 0;

  return (
    <>
      <section className="filters batch-block" aria-label="Origen de los leads">
        <div className="batch-input">
          <div className="batch-file">
            <h2>Archivo de leads</h2>
            <p className="filter-note">Sube un archivo CSV con una fila por lead y los títulos en la primera fila.</p>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              tabIndex={-1}
              aria-label="Archivo CSV de leads"
              onChange={(e) => {
                void onFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button type="button" className="secondary" onClick={() => fileRef.current?.click()}>
              <Upload />
              Subir archivo CSV
            </button>
            {readError && (
              <p className="param-error" role="alert">
                {readError}
              </p>
            )}
          </div>
          <div className="batch-paste field">
            <label htmlFor="batch-paste">O pega las filas copiadas de Excel (con la fila de títulos)</label>
            <textarea
              id="batch-paste"
              className="control text-area"
              rows={5}
              value={paste}
              spellCheck={false}
              autoComplete="off"
              placeholder={'IdOportunidad\tNombres\tApellidoPaterno\tCelular\tEmail\tPais'}
              onChange={(e) => setPaste(e.target.value)}
            />
            <div>
              <button type="button" className="secondary" disabled={paste.trim() === ''} onClick={() => load(paste, 'Filas pegadas')}>
                Leer las filas pegadas
              </button>
            </div>
          </div>
        </div>
        <div className="filters-foot">
          <button type="button" className="text-button" onClick={() => downloadText('plantilla-leads.csv', `﻿${templateCsv()}\r\n`)}>
            <Download />
            Descargar plantilla
          </button>
          <span style={{ flex: 1 }} />
          <button type="button" className="secondary" onClick={() => load(demoSampleText(), 'Muestra de prueba')}>
            Cargar muestra de prueba
          </button>
        </div>
        <details className="batch-columns">
          <summary>Columnas que se reconocen</summary>
          <p>
            <strong>IdOportunidad</strong> (obligatoria, un número entero), IdAlumno, Nombres (o Nombre1 y Nombre2), ApellidoPaterno, ApellidoMaterno (o Apellidos), Celular, Email (o Email1), Pais (código de dos letras, nombre o
            prefijo 51, 57, 52; también IdCodigoPais), Empresa, Cargo, Segmento y LinkedIn (el enlace del perfil, como linkedin.com/in/nombre). No importa si van en mayúsculas o con tildes. Cada lead necesita celular, email, nombre y apellido o enlace de LinkedIn para poder buscarlo.
          </p>
        </details>
      </section>

      {sample && sample.problems.length > 0 && (
        <section className="state error" role="alert">
          <h2>No se pudo leer la muestra</h2>
          {sample.problems.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </section>
      )}

      {!sample && (
        <section className="state">
          <h2>Carga una muestra para empezar</h2>
          <p>Sube el archivo, pega las filas de Excel o carga la muestra de prueba para recorrer el flujo sin datos reales.</p>
        </section>
      )}

      {sample && sample.problems.length === 0 && (
        <>
          <p className="notice">
            <Info />
            Los celulares, emails y enlaces de LinkedIn de los leads solo viven en esta pestaña mientras trabajas: no se guardan en el navegador, no se envían a la base de pruebas y no salen en la exportación.
          </p>

          <dl className="facts batch-facts">
            <div className="fact">
              <dt>Filas leídas</dt>
              <dd>{sample.totalRows.toLocaleString('es-PE')}</dd>
            </div>
            <div className="fact">
              <dt>Leads válidos</dt>
              <dd>{sample.leads.length.toLocaleString('es-PE')}</dd>
            </div>
            <div className="fact">
              <dt>Filas rechazadas</dt>
              <dd className={sample.rejected.length === 0 ? 'empty' : undefined}>{sample.rejected.length === 0 ? 'Ninguna' : sample.rejected.length.toLocaleString('es-PE')}</dd>
            </div>
            <div className="fact">
              <dt>IdOportunidad repetidos</dt>
              <dd className={sample.duplicates.length === 0 ? 'empty' : undefined}>
                {sample.duplicates.length === 0 ? 'Ninguno' : `${sample.duplicates.length.toLocaleString('es-PE')} (se usa la primera fila)`}
              </dd>
            </div>
            <div className="fact">
              <dt>Datos con avisos</dt>
              <dd className={sample.warnings.length === 0 ? 'empty' : undefined}>{sample.warnings.length === 0 ? 'Ninguno' : sample.warnings.length.toLocaleString('es-PE')}</dd>
            </div>
            <div className="fact">
              <dt>Origen</dt>
              <dd>{sourceLabel ?? 'Sin dato'}</dd>
            </div>
          </dl>

          {(sample.rejected.length > 0 || sample.duplicates.length > 0 || sample.warnings.length > 0) && (
            <details className="batch-issues">
              <summary>Ver filas rechazadas, repetidas y avisos</summary>
              <div className="table-scroll">
                <table>
                  <caption className="sr-only">Filas con problemas</caption>
                  <thead>
                    <tr>
                      <th>
                        <span className="th">Fila</span>
                      </th>
                      <th>
                        <span className="th">IdOportunidad</span>
                      </th>
                      <th>
                        <span className="th">Qué pasó</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sample.rejected.slice(0, 100).map((r) => (
                      <tr key={`r-${r.line}`}>
                        <td className="num">{r.line}</td>
                        <td>{r.idOportunidad || '—'}</td>
                        <td>Rechazada: {r.reason}</td>
                      </tr>
                    ))}
                    {sample.duplicates.slice(0, 100).map((d) => (
                      <tr key={`d-${d.line}`}>
                        <td className="num">{d.line}</td>
                        <td>{d.idOportunidad}</td>
                        <td>Repetida: se usa la primera fila de este IdOportunidad</td>
                      </tr>
                    ))}
                    {sample.warnings.slice(0, 100).map((w, i) => (
                      <tr key={`w-${w.line}-${w.field}-${i}`}>
                        <td className="num">{w.line}</td>
                        <td>{w.idOportunidad}</td>
                        <td>
                          Aviso en {w.field}: {w.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}

          <section className="figures" aria-label="Resumen de la muestra">
            <BarFigure number={1} title="Cobertura de datos de los leads" buckets={percentBuckets(sample.coverage)} fuente={sourceLabel ?? 'Muestra cargada'} suffix=" %" scaleMax={100} maxRows={5} />
            <BarFigure number={2} title="Leads por país" buckets={sample.byCountry} fuente={sourceLabel ?? 'Muestra cargada'} />
            <BarFigure number={3} title="Leads por segmento" buckets={sample.bySegment} fuente={sourceLabel ?? 'Muestra cargada'} />
          </section>

          {usable && (
            <section className="cuadro batch-cuadro" aria-labelledby="preview-title">
              <div className="cuadro-head">
                <div>
                  <h2 id="preview-title">
                    <span className="num">Cuadro 1.</span> Vista previa de los leads
                  </h2>
                  <p className="meta">
                    Primeros {Math.min(PREVIEW_ROWS, sample.leads.length)} de {sample.leads.length.toLocaleString('es-PE')}. Los celulares y emails se muestran ocultos.
                  </p>
                </div>
                <button type="button" className="text-button" aria-pressed={showData} onClick={() => setShowData((v) => !v)}>
                  {showData ? <EyeOff /> : <Eye />}
                  {showData ? 'Ocultar datos' : 'Mostrar datos'}
                </button>
              </div>
              <div className="table-scroll">
                <table>
                  <caption className="sr-only">Vista previa de los leads de la muestra</caption>
                  <thead>
                    <tr>
                      {['IdOportunidad', 'Nombre', 'País', 'Segmento', 'Celular', 'Email', 'Empresa', 'Cargo'].map((h, i) => (
                        <th key={h} className={i === 0 ? 'num' : undefined}>
                          <span className="th">{h}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sample.leads.slice(0, PREVIEW_ROWS).map((l) => (
                      <tr key={l.idOportunidad}>
                        <td className="num">{l.idOportunidad}</td>
                        <td>{[l.firstName, l.lastName, l.secondLastName].filter(Boolean).join(' ') || '—'}</td>
                        <td>{l.country ?? '—'}</td>
                        <td>{l.segment ?? '—'}</td>
                        <td className="contact">{l.phone ? (showData ? l.phone : maskPhone(l.phone)) : '—'}</td>
                        <td className="contact">{l.email ? (showData ? l.email : maskEmail(l.email)) : '—'}</td>
                        <td>{l.company || '—'}</td>
                        <td>{l.jobTitle || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="cuadro-foot">
                <Fuente text={sourceLabel ?? 'Muestra cargada'} />
              </div>
            </section>
          )}
        </>
      )}

      <div className="batch-actions">
        <button type="button" className="primary" disabled={!usable} onClick={onNext}>
          Continuar a la configuración
        </button>
      </div>
    </>
  );
}
