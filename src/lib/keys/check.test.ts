import { expect, it } from 'vitest';
import { interpretCheck, RATE_LIMIT_MESSAGE } from './check';

it('maps statuses to check states', () => {
  expect(interpretCheck('theirstack', 200, { credits_left: 40 }, 5)).toEqual({ state: 'ok', at: 5, balance: 40 });
  expect(interpretCheck('crustdata', 200, { account: { credits: 7 } }, 5).balance).toBe(7);
  expect(interpretCheck('enrichlayer', 200, { credit_balance: 9 }, 5).balance).toBe(9);
  expect(interpretCheck('lusha', 200, { pricing: {} }, 5)).toMatchObject({ state: 'ok', balance: null });
  expect(interpretCheck('peopledatalabs', 200, { status: 200 }, 5)).toMatchObject({ state: 'ok', balance: null });
  expect(interpretCheck('lusha', 401, null).state).toBe('rejected');
  expect(interpretCheck('peopledatalabs', 403, null).state).toBe('rejected');
  expect(interpretCheck('theirstack', 402, null).state).toBe('no_credits');
  expect(interpretCheck('peopledatalabs', 429, null)).toMatchObject({ state: 'error', detail: RATE_LIMIT_MESSAGE });
  expect(interpretCheck('theirstack', 502, null)).toMatchObject({ state: 'error', detail: 'No se pudo comprobar. Intenta de nuevo.' });
});
