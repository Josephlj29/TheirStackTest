/** Result of "Probar conexión (gratis)": a call to the provider's free balance endpoint, never a billable one. */
export type ProbeState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'ok'; balance: number | null }
  | { status: 'error'; message: string };

export const PROBE_IDLE: ProbeState = { status: 'idle' };

export const PROBE_NETWORK_ERROR = 'No se pudo conectar con el servicio de datos. Intenta de nuevo o avisa al administrador del módulo.';
