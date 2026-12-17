// The only way the app reaches a provider route of the server.

import { KEY_HEADER, QUERY_HEADER, type KeyProviderId } from './constants';
import { readKey } from './store';

/** `{ x-integra-clave }` only when this browser has a key for the provider. */
export function keyHeaders(id: KeyProviderId): Record<string, string> {
  const k = readKey(id);
  return k ? { [KEY_HEADER]: k.value } : {};
}

function merge(init: RequestInit | undefined, extra: Record<string, string>): RequestInit {
  const headers: Record<string, string> = {};
  new Headers(init?.headers).forEach((value, name) => {
    headers[name] = value;
  });
  Object.assign(headers, extra);
  return { ...init, headers };
}

/** fetch to a provider route (`/api-theirstack`, `/api-enrichlayer`, `/api-crustdata`, `/__people`) with the tester's key when there is one. */
export function providerFetch(id: KeyProviderId, url: string, init?: RequestInit): Promise<Response> {
  return fetch(url, merge(init, { ...keyHeaders(id), ...queryHeader(url) }));
}

/** `{ x-integra-query }` with the URL's query string (percent-encoded, without '?'), or nothing when it has none. */
export function queryHeader(url: string): Record<string, string> {
  const search = new URL(url, 'http://local.invalid').search.slice(1);
  return search ? { [QUERY_HEADER]: search } : {};
}
