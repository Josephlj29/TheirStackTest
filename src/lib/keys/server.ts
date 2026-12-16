// Pure helpers of the dev server. They never throw and never log.

import { SERVER_KEY_RE, USER_NAME_RE } from './constants';

/** The key sent by the browser when it is one well-formed value; otherwise the key configured on the server (possibly ''). */
export function pickKey(headerValue: string | string[] | undefined, envKey: string): string {
  try {
    if (typeof headerValue === 'string' && SERVER_KEY_RE.test(headerValue)) return headerValue;
  } catch {
    /* fall through to the server key */
  }
  return typeof envKey === 'string' ? envKey : '';
}

/** The tester name sent by the browser when it is valid; otherwise the configured default. */
export function pickUser(headerValue: string | string[] | undefined, fallback: string): string {
  try {
    if (typeof headerValue === 'string' && USER_NAME_RE.test(headerValue)) return headerValue;
  } catch {
    /* fall through to the default */
  }
  return fallback;
}
