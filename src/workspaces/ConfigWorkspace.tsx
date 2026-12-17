import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { downloadText } from '../components/batch/SampleStep';
import { Download, Info } from '../components/Icons';
import { runKeyCheck } from '../lib/keys/check';
import { KEY_PROVIDERS, type KeyProviderId } from '../lib/keys/constants';
import {
  maskKey,
  readKey,
  readUserName,
  removeKey,
  removeUserName,
  restoreKey,
  saveKey,
  saveUserName,
  setCheck,
  useProviderKeys,
  type KeyCheck,
  type StoredKey,
} from '../lib/keys/store';
import { buildExport, clearAll, exportFileName, formatBytes, importExport, importMessage, storageStats } from '../lib/storage/exchange';
import type { StorageStats } from '../lib/storage/types';
import { VOLATILE_NOTE } from '../lib/storage/useVolatile';

interface Props {
  /** Which providers the server holds a key for (booleans only); null while unknown. */
  serverProviders: Partial<Record<KeyProviderId, boolean>> | null;
  /** 'vercel' means the server holds no keys, so nothing here may mention the administrator's keys. */
  deployment?: 'vercel' | 'local';
}

const fmtMoney = (n: number) => n.toLocaleString('es-PE');
const fmtTime = (at: number) => new Date(at).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });

function originOf(own: StoredKey | null, server: boolean, deployment?: 'vercel' | 'local'): string {
  if (own) return own.remember ? 'Tuya · este navegador' : 'Tuya · solo esta pestaña';
  return server && deployment !== 'vercel' ? 'Del administrador' : 'Sin clave';
}

/** What the "Estado" column says about the tester's own key. */
function StatusCell({ own, checking }: { own: StoredKey | null; checking: boolean }) {
  if (!own) return <span className="cell-sub key-none">—</span>;
  if (checking) return <span role="status">Comprobando…</span>;
  const c: KeyCheck | undefined = own.check;
  if (!c) return <span>Sin verificar</span>;
  const when = <span className="cell-sub">Comprobada a las {fmtTime(c.at)}</span>;
  switch (c.state) {
    case 'ok':
      return (
        <>
          <span>{typeof c.balance === 'number' ? `Verificada · saldo ${fmtMoney(c.balance)} créditos` : 'Verificada'}</span>
          {when}
        </>
      );
    case 'rejected':
      return (
        <>
          <span className="key-bad">Rechazada</span>
          <span className="cell-sub">La clave no es válida o no tiene acceso a la API.</span>
        </>
      );
    case 'no_credits':
      return (
        <>
          <span>Sin créditos</span>
          {when}
        </>
      );
    default:
      return (
        <>
          <span>No se pudo comprobar</span>
          <span className="cell-sub">{c.detail ?? 'No se pudo comprobar. Intenta de nuevo.'}</span>
        </>
      );
  }
}

type DataNotice = { kind: 'ok' | 'error'; text: string } | null;

/** What this browser holds (consultas and lotes), with the way to take it out, bring it back, or erase it. */
function SavedData() {
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [statsFailed, setStatsFailed] = useState(false);
  const [busy, setBusy] = useState<'export' | 'import' | 'clear' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<DataNotice>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const eraseButton = useRef<HTMLButtonElement>(null);

  const load = useCallback(async () => {
    try {
      setStats(await storageStats());
      setStatsFailed(false);
    } catch {
      setStatsFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (confirming) cancelButton.current?.focus();
  }, [confirming]);

  const empty = stats !== null && stats.consultas === 0 && stats.lotes === 0;

  const exportAll = async () => {
    setBusy('export');
    setNotice(null);
    try {
      const doc = await buildExport();
      downloadText(exportFileName(), JSON.stringify(doc, null, 2), 'application/json');
      setNotice({ kind: 'ok', text: `Se exportaron ${doc.consultas.length} consultas y ${doc.lotes.length} lotes.` });
    } catch {
      setNotice({ kind: 'error', text: 'No se pudo preparar el archivo. Inténtalo de nuevo.' });
    }
    setBusy(null);
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy('import');
    setNotice(null);
    try {
      const result = await importExport(await file.text());
      setNotice(result.ok ? { kind: 'ok', text: importMessage(result) } : { kind: 'error', text: result.error });
    } catch {
      setNotice({ kind: 'error', text: 'No se pudo leer el archivo.' });
    }
    if (fileInput.current) fileInput.current.value = '';
    await load();
    setBusy(null);
  };

  const closeConfirm = () => {
    setConfirming(false);
    window.setTimeout(() => eraseButton.current?.focus(), 0);
  };

  const erase = async () => {
    setBusy('clear');
    const res = await clearAll();
    setNotice(res.ok ? { kind: 'ok', text: 'Se borraron los datos de esta pestaña.' } : { kind: 'error', text: 'No se pudo borrar. Inténtalo de nuevo.' });
    await load();
    setBusy(null);
    closeConfirm();
  };

  return (
    <section className="filters key-user data-saved" aria-labelledby="data-title">
      <div className="batch-section">
        <h2 id="data-title">Datos temporales de esta pestaña</h2>
        {statsFailed ? (
          <p className="param-error" role="alert">
            No se pudo leer lo que hay guardado.{' '}
            <button type="button" className="text-button" onClick={() => void load()}>
              Reintentar
            </button>
          </p>
        ) : (
          <dl className="data-counts" aria-busy={stats === null}>
            <div>
              <dt>Consultas</dt>
              <dd>{stats ? stats.consultas.toLocaleString('es-PE') : '…'}</dd>
            </div>
            <div>
              <dt>Lotes</dt>
              <dd>{stats ? stats.lotes.toLocaleString('es-PE') : '…'}</dd>
            </div>
            <div>
              <dt>Tamaño aproximado</dt>
              <dd>{stats ? formatBytes(stats.bytes) : '…'}</dd>
            </div>
          </dl>
        )}
        <p className="notice data-volatile">
          <Info />
          {VOLATILE_NOTE} Las exportaciones se descargan solo si las pedís.
        </p>

        <div className="data-actions">
          <button type="button" className="secondary" disabled={busy !== null || empty} aria-busy={busy === 'export'} title={empty ? 'Aún no hay nada guardado para exportar.' : undefined} onClick={() => void exportAll()}>
            <Download />
            {busy === 'export' ? 'Exportando…' : 'Exportar todo'}
          </button>
          <button type="button" className="secondary" disabled={busy !== null} aria-busy={busy === 'import'} onClick={() => fileInput.current?.click()}>
            {busy === 'import' ? 'Importando…' : 'Importar'}
          </button>
          <input ref={fileInput} className="sr-only" type="file" accept="application/json,.json" tabIndex={-1} aria-label="Archivo exportado para importar" onChange={(e) => void importFile(e.target.files?.[0])} />
          <button type="button" className="secondary data-erase" ref={eraseButton} disabled={busy !== null || empty || confirming} title={empty ? 'No hay nada que borrar.' : undefined} onClick={() => setConfirming(true)}>
            Borrar todo
          </button>
        </div>

        {confirming && stats && (
          <div className="data-confirm" role="group" aria-labelledby="data-confirm-text" onKeyDown={(e) => e.key === 'Escape' && closeConfirm()}>
            <p id="data-confirm-text">
              ¿Borrar {stats.consultas.toLocaleString('es-PE')} {stats.consultas === 1 ? 'consulta' : 'consultas'} y {stats.lotes.toLocaleString('es-PE')} {stats.lotes === 1 ? 'lote' : 'lotes'} de esta pestaña? No se puede deshacer.
            </p>
            <div className="data-actions">
              <button type="button" className="critical-button" disabled={busy !== null} onClick={() => void erase()}>
                {busy === 'clear' ? 'Borrando…' : 'Borrar todo'}
              </button>
              <button type="button" className="secondary" ref={cancelButton} disabled={busy === 'clear'} onClick={closeConfirm}>
                Cancelar
              </button>
            </div>
          </div>
        )}

        {notice && (
          <p className={notice.kind === 'error' ? 'param-error data-notice' : 'field-help data-notice'} role={notice.kind === 'error' ? 'alert' : 'status'}>
            {notice.text}
          </p>
        )}
      </div>
    </section>
  );
}

export function ConfigWorkspace({ serverProviders, deployment }: Props) {
  const keys = useProviderKeys();
  const [editing, setEditing] = useState<KeyProviderId | null>(null);
  const [draft, setDraft] = useState('');
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState<Partial<Record<KeyProviderId, boolean>>>({});
  const [removed, setRemoved] = useState<{ id: KeyProviderId; rec: StoredKey } | null>(null);
  const undoTimer = useRef<number | undefined>(undefined);
  const rowButton = useRef<Partial<Record<KeyProviderId, HTMLButtonElement | null>>>({});
  const input = useRef<HTMLInputElement>(null);

  const [userDraft, setUserDraft] = useState(() => readUserName() ?? '');
  const [userError, setUserError] = useState<string | null>(null);
  const [userSaved, setUserSaved] = useState<'saved' | 'cleared' | null>(null);

  useEffect(() => {
    if (editing) input.current?.focus();
  }, [editing]);
  useEffect(() => () => window.clearTimeout(undoTimer.current), []);

  const open = (id: KeyProviderId) => {
    setEditing(id);
    setDraft('');
    setShow(false);
    setRemember(false);
    setError(null);
  };

  const close = (id: KeyProviderId) => {
    setEditing(null);
    setDraft('');
    setError(null);
    window.setTimeout(() => rowButton.current[id]?.focus(), 0);
  };

  const check = async (id: KeyProviderId) => {
    setChecking((c) => ({ ...c, [id]: true }));
    const result = await runKeyCheck(id);
    setCheck(id, result);
    setChecking((c) => ({ ...c, [id]: false }));
  };

  const submit = (e: FormEvent, id: KeyProviderId) => {
    e.preventDefault();
    const res = saveKey(id, draft, remember);
    if (!res.ok) {
      setError(res.message);
      input.current?.focus();
      return;
    }
    close(id);
    void check(id);
  };

  const onEditorKey = (e: KeyboardEvent, id: KeyProviderId) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close(id);
    }
  };

  const remove = (id: KeyProviderId) => {
    const rec = readKey(id);
    removeKey(id);
    if (editing === id) setEditing(null);
    if (!rec) return;
    setRemoved({ id, rec });
    window.clearTimeout(undoTimer.current);
    undoTimer.current = window.setTimeout(() => setRemoved(null), 8000);
  };

  const undo = () => {
    if (!removed) return;
    window.clearTimeout(undoTimer.current);
    restoreKey(removed.id, removed.rec);
    setRemoved(null);
  };

  const submitUser = (e: FormEvent) => {
    e.preventDefault();
    if (userDraft.trim() === '') {
      removeUserName();
      setUserError(null);
      setUserSaved('cleared');
      return;
    }
    const res = saveUserName(userDraft);
    if (!res.ok) {
      setUserError(res.message);
      setUserSaved(null);
      return;
    }
    setUserDraft(res.value);
    setUserError(null);
    setUserSaved('saved');
  };

  const removedName = removed ? KEY_PROVIDERS.find((p) => p.id === removed.id)?.name : null;

  return (
    <main className="work">
      <header className="question">
        <div>
          <h1>Configuración</h1>
          <p>
            {deployment === 'vercel'
              ? 'Ingresa tus propias claves para usar cada proveedor. Quedan solo en este navegador.'
              : 'Ingresa tus propias claves para probar con tu cuenta. Si un proveedor queda sin clave propia, se usa la del administrador, si existe.'}
          </p>
        </div>
      </header>

      <section className="cuadro key-cuadro" aria-labelledby="keys-title">
        <div className="cuadro-head">
          <h2 id="keys-title">
            <span className="num">Cuadro 1.</span> Claves de acceso por proveedor
          </h2>
        </div>

        {removed && (
          <p className="key-notice" role="status">
            Clave de {removedName} quitada.{' '}
            <button type="button" className="text-button" onClick={undo}>
              Deshacer
            </button>
          </p>
        )}

        <div className="table-scroll">
          <table className="key-table">
            <thead>
              <tr>
                <th scope="col"><span className="th">Proveedor</span></th>
                <th scope="col"><span className="th">Clave</span></th>
                <th scope="col"><span className="th">Origen</span></th>
                <th scope="col"><span className="th">Estado</span></th>
                <th scope="col"><span className="th">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {KEY_PROVIDERS.flatMap(({ id, name }) => {
                const own = keys[id];
                const busy = checking[id] === true;
                const rows = [
                  <tr key={id} className="key-row">
                    <td className="key-provider cell-title">{name}</td>
                    <td className="key-mask">{own ? maskKey(own.value) : '—'}</td>
                    <td>{originOf(own, serverProviders?.[id] === true, deployment)}</td>
                    <td>
                      <StatusCell own={own} checking={busy} />
                    </td>
                    <td>
                      <div className="key-actions">
                        <button
                          type="button"
                          className="text-button"
                          ref={(el) => {
                            rowButton.current[id] = el;
                          }}
                          aria-expanded={editing === id}
                          aria-controls={`key-editor-${id}`}
                          disabled={editing === id}
                          onClick={() => open(id)}
                        >
                          {own ? 'Cambiar' : 'Agregar'}
                        </button>
                        <button type="button" className="text-button" disabled={!own || busy} title={own ? undefined : 'Agrega tu clave para poder probarla.'} onClick={() => void check(id)}>
                          {busy ? 'Probando…' : 'Probar'}
                        </button>
                        <button type="button" className="text-button" disabled={!own} onClick={() => remove(id)}>
                          Quitar
                        </button>
                      </div>
                    </td>
                  </tr>,
                ];
                if (editing === id) {
                  rows.push(
                    <tr key={`${id}-editor`} className="key-editor" id={`key-editor-${id}`}>
                      <td colSpan={5}>
                        <form className="key-form" onSubmit={(e) => submit(e, id)} onKeyDown={(e) => onEditorKey(e, id)} noValidate>
                          <div className="field key-field">
                            <label htmlFor={`key-input-${id}`}>Clave de acceso (API key) de {name}</label>
                            <div className="key-input-row">
                              <input
                                id={`key-input-${id}`}
                                ref={input}
                                className="control text-input"
                                type={show ? 'text' : 'password'}
                                value={draft}
                                autoComplete="off"
                                autoCapitalize="off"
                                spellCheck={false}
                                aria-invalid={error ? true : undefined}
                                aria-describedby={error ? `key-error-${id}` : `key-help-${id}`}
                                onChange={(e) => {
                                  setDraft(e.target.value);
                                  if (error) setError(null);
                                }}
                              />
                              <button type="button" className="text-button" aria-pressed={show} onClick={() => setShow((s) => !s)}>
                                {show ? 'Ocultar' : 'Mostrar'}
                              </button>
                            </div>
                            {error && (
                              <div className="param-error" role="alert" id={`key-error-${id}`}>
                                {error}
                              </div>
                            )}
                          </div>
                          <div className="key-remember">
                            <label className="toggle-field">
                              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                              Recordar en este navegador
                            </label>
                            <p className="field-help" id={`key-help-${id}`}>
                              Si no la recuerdas, se borra al cerrar la pestaña.
                            </p>
                          </div>
                          <div className="key-buttons">
                            <button type="submit" className="primary">
                              Guardar
                            </button>
                            <button type="button" className="secondary" onClick={() => close(id)}>
                              Cancelar
                            </button>
                          </div>
                        </form>
                      </td>
                    </tr>,
                  );
                }
                return rows;
              })}
            </tbody>
          </table>
        </div>

        <div className="cuadro-foot">
          <p className="fuente key-fuente">
            Las claves quedan solo en este navegador y viajan al servidor local en cada consulta. No se guardan en el historial ni en las exportaciones.
          </p>
        </div>
      </section>

      <section className="filters key-user" aria-labelledby="user-title">
        <form className="batch-section" onSubmit={submitUser} noValidate>
          <h2 id="user-title">Nombre para el registro</h2>
          <div className="key-user-row">
            <div className="field">
              <label htmlFor="user-name">Tu nombre (opcional)</label>
              <input
                id="user-name"
                className="control text-input"
                type="text"
                value={userDraft}
                maxLength={50}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={userError ? true : undefined}
                aria-describedby={userError ? 'user-error' : 'user-help'}
                onChange={(e) => {
                  setUserDraft(e.target.value);
                  setUserError(null);
                  setUserSaved(null);
                }}
              />
            </div>
            <button type="submit" className="secondary">
              Guardar
            </button>
          </div>
          {userError ? (
            <div className="param-error" role="alert" id="user-error">
              {userError}
            </div>
          ) : (
            <p className="field-help" id="user-help">
              Tu nombre se guarda con cada consulta y lote, y aparece en las exportaciones.
            </p>
          )}
          {userSaved && (
            <p className="field-help" role="status">
              {userSaved === 'saved' ? 'Nombre guardado en este navegador.' : 'Nombre quitado.'}
            </p>
          )}
        </form>
      </section>

      <SavedData />
    </main>
  );
}
