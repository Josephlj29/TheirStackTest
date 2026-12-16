import { expect, it } from 'vitest';
import { effectiveProviders } from './effective';

it('a provider is available with the server key or the tester key', () => {
  const out = effectiveProviders(
    { theirstack: true, enrichlayer: false, crustdata: false },
    { enrichlayer: { value: 'abcdefgh' }, lusha: { value: 'abcdefgh' }, crustdata: null },
  );
  expect(out).toEqual({ theirstack: true, enrichlayer: true, crustdata: false, peopledatalabs: false, lusha: true });
});

it('with nothing anywhere every provider is unavailable', () => {
  expect(Object.values(effectiveProviders({}, {})).every((v) => v === false)).toBe(true);
});

it('losing the tester key falls back to the server', () => {
  expect(effectiveProviders({ lusha: true }, { lusha: null }).lusha).toBe(true);
  expect(effectiveProviders({ lusha: false }, { lusha: null }).lusha).toBe(false);
});
