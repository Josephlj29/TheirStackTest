// Shared by the browser and the dev server: no DOM, no React, no Node imports.

export type KeyProviderId = 'theirstack' | 'enrichlayer' | 'crustdata' | 'peopledatalabs' | 'lusha';

/** Display order of the providers in Configuración. */
export const KEY_PROVIDERS: { id: KeyProviderId; name: string }[] = [
  { id: 'theirstack', name: 'TheirStack' },
  { id: 'enrichlayer', name: 'EnrichLayer' },
  { id: 'crustdata', name: 'Crustdata' },
  { id: 'peopledatalabs', name: 'People Data Labs' },
  { id: 'lusha', name: 'Lusha' },
];

/** Header that carries the tester's own key to the local server. The server removes it before calling the provider. */
export const KEY_HEADER = 'x-integra-clave';
/** Header that carries the optional tester name used to label saved queries and lotes. */
export const USER_HEADER = 'x-integra-usuario';

/**
 * Copy of a provider call's query string, sent as a header. Vercel's docs do not say whether a rewrite keeps the
 * original query string, so the deployed relay falls back to this header when the rewritten URL lost it.
 */
export const QUERY_HEADER = 'x-integra-query';

/** What the server accepts as a key from the browser: printable ASCII without spaces. */
export const SERVER_KEY_RE = /^[\x21-\x7E]{8,512}$/;
export const USER_NAME_RE = /^[A-Za-z0-9._@-]{1,50}$/;
