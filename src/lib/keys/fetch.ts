// The only way the app reaches a provider route or the storage routes of the local server.

import { KEY_HEADER, USER_HEADER, type KeyProviderId } from './constants';
import { readKey, readUserName } from './store';

/** `{ x-integra-clave }` only when this browser has a key for the provider. */
export function keyHeaders(id: KeyProviderId): Record<string, string> {
  const k = readKey(id);
  return k ? { [KEY_HEADER]: k.value } : {};
}

/** `{ x-integra-usuario }` only when the tester set a name. */
export function userHeaders(): Record<string, string> {
  const u = readUserName();
  return u ? { [USER_HEADER]: u } : {};
}

function merge(init: RequestInit | undefined, extra: Record<string, string>): RequestInit {
  const headers: Record<string, string> = {};
  new Headers(init?.headers).forEach((value, name) => {
    headers[name] = value;
  });
  Object.assign(headers, extra);
  return { ...init, headers };
}

/** fetch to a provider route (`/api`, `/api-enrichlayer`, `/api-crustdata`, `/__people`) with the tester's key when there is one. */
export function providerFetch(id: KeyProviderId, url: string, init?: RequestInit): Promise<Response> {
  return fetch(url, merge(init, keyHeaders(id)));
}

/** fetch to `/__guardar` or `/__lote*` with the tester's name when there is one. */
export function storageFetch(url: string, init?: RequestInit): Promise<Response> {
  return fetch(url, merge(init, userHeaders()));
}
